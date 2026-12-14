import { useEffect, useState } from "react";
import { isOfflinePreviewMode, supabase } from "@/lib/supabase";

const customerOptions = [
  ["getting_started", "Getting started", "Occasional help getting started with Cleanr."],
  ["recurring_service", "Service continuity", "Optional suggestions for repeat cleaning and maintaining your service relationship."],
  ["promotions", "Offers and news", "Optional promotional offers and Cleanr news."],
] as const;
const cspOptions = [
  ["professional_development", "Professional development", "Optional guidance for developing your skills and independent practice."],
  ["collective_opportunities", "Collective opportunities", "Optional information about ways to contribute or explore opportunities through Cleanr."],
  ["promotions", "Offers and news", "Optional promotional offers and Cleanr news."],
] as const;
type Purpose = typeof customerOptions[number][0] | typeof cspOptions[number][0];
type Choices = Partial<Record<Purpose, boolean>>;
const NOTICE = "optional-email-v1";

export function OptionalEmailPreferences({ profileId, role }: { profileId: string; role: "customer" | "csp" }) {
  const options = role === "customer" ? customerOptions : cspOptions;
  const [saved, setSaved] = useState<Choices | null>(null);
  const [draft, setDraft] = useState<Choices>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    setSaved(null); setDraft({}); setMessage(""); setError(false);
    async function load() {
      try {
        if (isOfflinePreviewMode) throw Error("offline");
        const user = await supabase.auth.getUser();
        if (user.error || user.data.user?.id !== profileId) throw Error("session");
        const result = await supabase.rpc("list_my_optional_email_preferences");
        if (result.error || !Array.isArray(result.data)) throw Error("load");
        const next: Choices = {};
        for (const row of result.data) {
          if (options.some(([purpose]) => purpose === row.purpose)) {
            next[row.purpose as Purpose] = row.opted_in === true && row.notice_version === NOTICE;
          }
        }
        if (live) { setSaved(next); setDraft(next); }
      } catch {
        if (live) { setError(true); setMessage("Email preferences are unavailable. Please try again."); }
      }
    }
    void load();
    return () => { live = false; };
  }, [profileId, role, reload]);
  const changed = options.filter(([purpose]) => Boolean(saved?.[purpose]) !== Boolean(draft[purpose]));
  async function save() {
    if (!saved || !changed.length || busy) return;
    setBusy(true); setMessage(""); setError(false);
    try {
      const user = await supabase.auth.getUser();
      if (user.error || user.data.user?.id !== profileId) throw Error("session");
      const rows = changed.map(([purpose]) => ({ profile_id: profileId, purpose, opted_in: draft[purpose] === true, notice_version: NOTICE }));
      const result = await supabase.from("optional_email_preference_history").insert(rows);
      if (result.error) throw result.error;
      setSaved({ ...draft });
      setMessage("Your email preferences have been saved.");
    } catch {
      setError(true); setMessage("Could not confirm your preferences were saved. Reload to check your current choices.");
      setSaved(null);
    } finally { setBusy(false); }
  }
  const dark = role === "csp";
  return (
    <section className={dark ? "mb-7 rounded-2xl border border-white/10 bg-white/5 p-4" : "provider-card mb-4"}>
      <h2 className="text-sm font-semibold">Optional email preferences</h2>
      <p className={"mt-1 text-xs leading-5 " + (dark ? "text-white/60" : "text-[#667085]")}>
        Choose which optional emails you want from Cleanr. These choices do not change essential account, booking, payment or service communications. You can change them at any time.
      </p>
      {saved !== null ? <>
        <fieldset disabled={busy} className="mt-3 space-y-3">
          <legend className="sr-only">Optional email topics</legend>
          {options.map(([purpose, title, description]) => (
            <label key={purpose} className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={draft[purpose] === true} onChange={e => setDraft(prev => ({...prev,[purpose]:e.target.checked}))}
                className={"mt-1 h-4 w-4 shrink-0 " + (dark ? "accent-[#0A84FF]" : "accent-[#166534]")} />
              <span><span className="block font-medium">{title}</span><span className={"block text-xs leading-5 " + (dark ? "text-white/60" : "text-[#667085]")}>{description}</span></span>
            </label>
          ))}
        </fieldset>
        <button type="button" disabled={busy || !changed.length} onClick={() => void save()}
          className={"mt-4 w-full rounded-xl py-2.5 text-sm font-semibold disabled:opacity-50 " + (dark ? "bg-[#0A84FF] text-white" : "bg-[#166534] text-white")}>
          {busy ? "Saving…" : "Save email preferences"}
        </button>
      </> : !error ? <p className="mt-3 text-xs">Loading preferences…</p> : <button type="button" onClick={() => setReload(n => n+1)} className="mt-3 text-sm underline">Reload preferences</button>}
      {message ? <p className={"mt-2 text-xs " + (error ? (dark ? "text-red-300" : "text-red-700") : "")} role={error ? "alert" : "status"}>{message}</p> : null}
    </section>
  );
}
