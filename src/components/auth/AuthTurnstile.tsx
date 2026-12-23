import { useEffect, useRef, useState } from "react";
import { isOfflinePreviewMode } from "../../lib/supabase";

// Turnstile site keys are public. Never place the matching secret in this file
// or in a VITE_ variable. An override allows a separate widget for previews.
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || "0x4AAAAAAG-O-VruBCKkesDW";
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    theme: "light";
    size: "flexible" | "compact";
    appearance: "interaction-only";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
    "timeout-callback": () => void;
  }) => string;
  remove: (id: string) => void;
};

function getApi() {
  return (window as Window & { turnstile?: TurnstileApi }).turnstile;
}

let scriptPromise: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  const api = getApi();
  if (api) return Promise.resolve(api);
  if (!scriptPromise) {
    scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.async = true;
      const fail = () => {
        window.clearTimeout(timeout);
        script.remove();
        reject(new Error("Security verification could not load."));
      };
      const timeout = window.setTimeout(fail, 15000);
      script.onload = () => {
        window.clearTimeout(timeout);
        const loaded = getApi();
        if (loaded) resolve(loaded);
        else fail();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      scriptPromise = undefined;
      throw error;
    });
  }
  return scriptPromise;
}

export default function AuthTurnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (isOfflinePreviewMode) return;
    let active = true;
    let widget: string | undefined;
    let api: TurnstileApi | undefined;
    onToken(null);
    void loadTurnstile().then((loaded) => {
      if (!active || !container.current) return;
      api = loaded;
      widget = loaded.render(container.current, {
        sitekey: SITE_KEY,
        theme: "light",
        size: container.current.clientWidth < 300 ? "compact" : "flexible",
        appearance: "interaction-only",
        callback: (token) => {
          if (!active) return;
          setProblem(false);
          onToken(token);
        },
        "expired-callback": () => {
          if (active) onToken(null);
        },
        "error-callback": () => {
          if (!active) return;
          onToken(null);
          setProblem(true);
        },
        "timeout-callback": () => {
          if (!active) return;
          onToken(null);
          setProblem(true);
        },
      });
    }).catch(() => {
      if (active) {
        onToken(null);
        setProblem(true);
      }
    });
    return () => {
      active = false;
      if (widget !== undefined) api?.remove(widget);
    };
  }, [onToken, retry]);

  if (isOfflinePreviewMode) return null;
  return (
    <div>
      <div ref={container} />
      {problem && (
        <div className="text-xs text-slate-600" role="status">
          Security verification could not finish.{" "}
          <button type="button" className="font-medium underline text-[#0A84FF]" onClick={() => {
            setProblem(false);
            onToken(null);
            setRetry((n) => n + 1);
          }}>Try again</button>
        </div>
      )}
    </div>
  );
}
