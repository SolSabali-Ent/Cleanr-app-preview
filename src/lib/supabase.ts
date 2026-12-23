import { createClient } from '@supabase/supabase-js'

const publicHostMode = import.meta.env.VITE_PUBLIC_HOST_MODE === '1'
const configuredSupabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const configuredSupabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
const configuredLegacyAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const configuredSupabaseKey = configuredSupabasePublishableKey ?? configuredLegacyAnonKey

/**
 * GitHub Pages is allowed to use the live Cleanr backend when browser-safe Supabase
 * configuration is supplied at build time. Offline mode is only a fallback for local/public
 * UI previews that genuinely have no backend configuration.
 */
export const isOfflinePreviewMode = Boolean(
  (publicHostMode || import.meta.env.DEV) && (!configuredSupabaseUrl || !configuredSupabaseKey)
)

const supabaseUrl =
  configuredSupabaseUrl ||
  (isOfflinePreviewMode ? 'https://offline.cleanr.invalid' : undefined)

const supabaseKey =
  configuredSupabaseKey ||
  (isOfflinePreviewMode ? 'cleanr-preview-offline' : undefined)

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing Supabase environment variables')
}

/**
 * Offline preview transport. It intercepts requests before they hit the network
 * so the UI can still render in explicit no-backend preview contexts.
 */
async function offlineSupabaseFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const request = input instanceof Request ? input : new Request(input, init)
  const url = new URL(request.url)
  const method = request.method.toUpperCase()

  const jsonResponse = (body: unknown, status = 200) =>
    new Response(method === 'HEAD' ? null : JSON.stringify(body), {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Content-Range': '0-0/0',
      },
    })

  if (url.pathname.startsWith('/auth/v1/')) {
    if (url.pathname.endsWith('/user')) {
      return jsonResponse({ user: null })
    }
    return jsonResponse({ session: null, user: null })
  }

  if (url.pathname.includes('/rpc/')) {
    return jsonResponse(null)
  }

  if (url.pathname.startsWith('/rest/v1/')) {
    return jsonResponse([])
  }

  if (url.pathname.startsWith('/storage/v1/')) {
    return jsonResponse([])
  }

  return jsonResponse(null)
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  ...(isOfflinePreviewMode
    ? {
        global: { fetch: offlineSupabaseFetch },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    : {}),
})

type PasswordSignInResult = {
  error: { message: string } | null
  retryWithFreshCaptcha?: boolean
}

/**
 * Normal password login should go through supabase-js. A small subset of browser/client
 * states can receive a valid password-token response that auth-js rejects as
 * "Auth session or user missing". When that exact parser-level failure occurs, retry
 * against the same Supabase password endpoint and explicitly hydrate the returned session.
 * Invalid credentials and every other auth error still come directly from Supabase.
 */
export async function signInWithPasswordResilient(
  email: string, password: string, captchaToken?: string, retryWithFreshCaptcha = false
): Promise<PasswordSignInResult> {
  const normalizedEmail = email.trim()
  const parserError = { message: 'Auth session or user missing' }
  if (!retryWithFreshCaptcha || !captchaToken) {
    const firstAttempt = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
      options: { captchaToken },
    })

    if (!firstAttempt.error) return { error: null }
    if (firstAttempt.error.message !== parserError.message || isOfflinePreviewMode) {
      return { error: firstAttempt.error }
    }
    // Turnstile tokens are single use. The form obtains a fresh token before
    // the existing raw password endpoint fallback can be attempted.
    if (captchaToken) {
      return {
        error: { message: 'Please complete the security check again, then retry sign in.' },
        retryWithFreshCaptcha: true,
      }
    }
  }

  const authUrl = supabaseUrl as string
  const authKey = supabaseKey as string

  try {
    const response = await fetch(`${authUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: authKey,
        Authorization: `Bearer ${authKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: normalizedEmail, password,
        ...(captchaToken ? { gotrue_meta_security: { captcha_token: captchaToken } } : {}),
      }),
    })

    const payload = (await response.json().catch(() => null)) as
      | {
          access_token?: string
          refresh_token?: string
          error_description?: string
          msg?: string
          message?: string
        }
      | null

    if (!response.ok) {
      return {
        error: {
          message:
            payload?.error_description || payload?.msg || payload?.message || 'Unable to sign in. Please try again.',
        },
      }
    }

    if (!payload?.access_token || !payload.refresh_token) {
      return { error: parserError }
    }

    const { error: setSessionError } = await supabase.auth.setSession({
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
    })

    return { error: setSessionError }
  } catch {
    return { error: parserError }
  }
}
