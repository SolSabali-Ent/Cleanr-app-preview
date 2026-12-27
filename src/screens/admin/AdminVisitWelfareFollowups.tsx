import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { AdminNotice, AdminSecondaryButton, AdminSectionHeader, AdminStatus } from "./AdminUi";

type Action = "claim" | "contact_attempted" | "no_response" | "provider_reports_safe" | "escalate_concern";
type Entry = { action: Action | "provider_self_reported_safe" | "customer_corroborated_completion" | "customer_requested_review"; channel: string | null; note: string; actor_id: string; recorded_at: string };
type Followup = { booking_id: string; provider_id: string; scheduled_start: string; booking_status: string; owner_id: string | null; welfare_status: string; version: number; history: Entry[] };
const labels: Record<string,string> = {
  unverified: "Welfare unverified", followup_in_progress: "Follow-up in progress", no_response: "No response recorded",
  provider_reports_safe: "CSP reports safe", escalate_concern: "Safety concern escalated",
  claim: "Ownership acknowledged", contact_attempted: "Contact attempted",
  provider_self_reported_safe: "CSP independently reports safe", incident_review_required: "Open incident requires review",
  customer_corroborated_completion: "Household confirms service", customer_requested_review: "Household requests review",
};
function label(value: string) { return labels[value] ?? value; }
function when(value: string) { return new Date(value).toLocaleString(); }

function WelfareRow({ row, actor, refresh }: { row: Followup; actor: string | null; refresh: () => Promise<void> }) {
  const [note,setNote] = useState("");
  const [channel,setChannel] = useState("phone");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string|null>(null);
  const [notice,setNotice] = useState<string|null>(null);
  const pending = useRef<{key:string;id:string}|null>(null);
  const owned = Boolean(actor && row.owner_id === actor);
  async function record(action: Action) {
    if (busy || !actor) return;
    const value = note.trim();
    const contact = action !== "claim" && action !== "escalate_concern";
    if ((action !== "claim" || row.owner_id) && value.length < 10) { setError("Record a brief factual note of at least 10 characters."); return; }
    if (action === "provider_reports_safe" && !window.confirm("Record only if you personally received a direct report from the CSP that they are safe. This does not confirm service completion. Continue?")) return;
    if (action === "claim" && row.owner_id && !owned && !window.confirm("Take ownership of this follow-up? The previous owner remains in the audit history.")) return;
    const key = JSON.stringify([row.version,action,contact?channel:null,value]);
    if (pending.current?.key !== key) pending.current = {key,id:crypto.randomUUID()};
    setBusy(true); setError(null); setNotice(null);
    try {
      const {error: rpcError} = await supabase.rpc("admin_record_visit_welfare_action", {
        p_booking_id:row.booking_id,p_request_id:pending.current.id,p_expected_version:row.version,
        p_action:action,p_channel:contact?channel:null,p_note:value
      });
      if (rpcError) throw rpcError;
      pending.current=null; setNote(""); setNotice("Welfare record saved. No service or payment change.");
      await refresh();
    } catch (e) {
      setError("Could not confirm the record was saved. Refresh before repeating the action. "+(typeof e==="object" && e && "message" in e ? String(e.message) : ""));
    } finally { setBusy(false); }
  }
  return <article className="rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><p className="font-semibold text-slate-950">{when(row.scheduled_start)}</p><p className="text-xs text-slate-500">Booking {row.booking_id} · {row.booking_status}</p></div>
      <AdminStatus tone={["provider_reports_safe","provider_self_reported_safe"].includes(row.welfare_status)?"success":["escalate_concern","incident_review_required"].includes(row.welfare_status)?"danger":"warning"}>{label(row.welfare_status)}</AdminStatus>
    </div>
    <p className="mt-2 text-xs text-slate-600">Owner: {owned?"You":row.owner_id??"Unassigned"} · CSP: {row.provider_id}</p>
    <p className="mt-2 text-xs text-slate-500">Record actual contact and reports only. No automatic alert or emergency dispatch. Immediate danger: call 911 when safe to do so.</p>
    <textarea aria-label="Private welfare note" value={note} maxLength={500} onChange={e=>setNote(e.target.value)} rows={2} placeholder="Brief factual note — avoid unnecessary sensitive details" className="mt-3 w-full rounded-lg border border-slate-200 p-2 text-sm"/>
    {!owned ? <AdminSecondaryButton disabled={busy||!actor} onClick={()=>void record("claim")}>{row.owner_id?"Take ownership":"Acknowledge and take ownership"}</AdminSecondaryButton> : <>
      <label className="mt-2 block text-xs text-slate-600">Contact method <select value={channel} onChange={e=>setChannel(e.target.value)} className="ml-2 rounded border border-slate-200 p-1"><option value="phone">Phone</option><option value="in_app">In-app</option><option value="in_person">In person</option><option value="other_authorized">Other authorized</option></select></label>
      <div className="mt-3 flex flex-wrap gap-2">
        <AdminSecondaryButton disabled={busy} onClick={()=>void record("contact_attempted")}>Log contact attempt</AdminSecondaryButton>
        <AdminSecondaryButton disabled={busy} onClick={()=>void record("no_response")}>Log no response</AdminSecondaryButton>
        <AdminSecondaryButton disabled={busy||channel==="other_authorized"} onClick={()=>void record("provider_reports_safe")}>Record CSP reports safe</AdminSecondaryButton>
        <AdminSecondaryButton disabled={busy} onClick={()=>void record("escalate_concern")}>Record escalated concern</AdminSecondaryButton>
      </div>
    </>}
    {error?<p role="alert" className="mt-2 text-xs text-red-700">{error}</p>:null}
    {notice?<p role="status" className="mt-2 text-xs text-emerald-700">{notice}</p>:null}
    <details className="mt-3 border-t border-slate-200 pt-2"><summary className="cursor-pointer text-xs font-semibold">Private audit history ({row.history.length})</summary>
      {[...row.history].sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)).map((entry,i)=><div key={i} className="mt-2 border-b border-slate-100 pb-2 text-xs text-slate-600"><p className="font-medium">{label(entry.action)} · {when(entry.recorded_at)}</p><p>{entry.action==="provider_self_reported_safe"?"CSP":entry.action==="customer_corroborated_completion"||entry.action==="customer_requested_review"?"Household":"Operator"} {entry.actor_id}{entry.channel?" · "+entry.channel:""}</p><p className="whitespace-pre-wrap break-words">{entry.note}</p></div>)}
    </details>
  </article>;
}

export function AdminVisitWelfareFollowups() {
  const [rows,setRows]=useState<Followup[]>([]);
  const [actor,setActor]=useState<string|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const load=useCallback(async()=>{
    setLoading(true); setError(null);
    try {
      const [r,u]=await Promise.all([supabase.rpc("get_admin_visit_welfare_followups"),supabase.auth.getUser()]);
      if(r.error) throw r.error;
      if(u.error||!u.data.user) throw new Error("Current admin session required.");
      setActor(u.data.user.id);setRows((r.data??[]) as Followup[]);
    } catch {setRows([]);setActor(null);setError("Welfare follow-ups unavailable. Do not assume there are no open concerns.");}
    finally {setLoading(false);}
  },[]);
  useEffect(()=>{void load();},[load]);
  return <section>
    <AdminSectionHeader title="CSP welfare follow-up" description="Separate personal safety reports from service completion. Manual operator follow-up only; not a monitored emergency service."/>
    <div className="mt-3 space-y-3">
      <AdminSecondaryButton disabled={loading} onClick={()=>void load()}>Refresh welfare records</AdminSecondaryButton>
      {error?<AdminNotice tone="danger">{error}</AdminNotice>:loading?<p className="text-sm text-slate-500">Loading welfare records…</p>:rows.length===0?<p className="text-sm text-slate-500">No welfare follow-ups surfaced.</p>:rows.map(row=><WelfareRow key={row.booking_id} row={row} actor={actor} refresh={load}/>)}
    </div>
  </section>;
}
