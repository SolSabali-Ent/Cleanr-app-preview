import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Recovery = { eligible: boolean; audience: "provider" | "customer"; provider_reported: boolean; reconciled?: boolean; customer_response: "completed" | "needs_review" | null };

export function CompletionRecoveryCard({ bookingId, audience }: { bookingId: string; audience: Recovery["audience"] }) {
  const [state,setState]=useState<Recovery|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    async function load(){
      const {data,error:err}=await supabase.rpc("get_my_completion_recovery",{p_booking_id:bookingId});
      if(!active)return;
      if(err){setError(true);return;}
      setState(data as Recovery);setError(false);
    }
    void load();
    const timer=setInterval(()=>void load(),15000);
    return ()=>{active=false;clearInterval(timer);};
  },[bookingId]);
  async function submit(response?: "completed" | "needs_review"){
    if(busy)return;
    if(!window.confirm(response==="completed"?"Confirm only if the cleaning was completed.":response==="needs_review"?"Record that the visit needs review?":"Confirm only if you are safe, have left the property, and completed the cleaning."))return;
    setBusy(true);setError(false);
    try {
      const {data,error:err}=response
        ? await supabase.rpc("respond_my_overdue_completion",{p_booking_id:bookingId,p_response:response})
        : await supabase.rpc("report_my_overdue_completion",{p_booking_id:bookingId});
      if(err)throw err;
      setState(data as Recovery);
    } catch {setError(true);} finally {setBusy(false);}
  }
  if(error&&!state)return audience==="provider"?<p role="alert" className="mt-3 text-sm">Recovery unavailable. Refresh or use completion assistance.</p>:null;
  if(!state||state.audience!==audience||(!state.eligible&&!state.reconciled)||(audience==="customer"&&!state.provider_reported))return null;
  const buttonClass="mt-2 w-full rounded-xl border border-current px-3 py-3 text-sm font-semibold disabled:opacity-50";
  return <section className="my-3 rounded-xl border border-current/20 p-4">
    <p className="font-semibold">{audience==="provider"?"Recover your visit":"Confirm your previous visit"}</p>
    {state.customer_response?<p role="status" className="mt-2 text-sm">{state.reconciled?"Visit confirmed by both participants. Payment is processed separately.":state.customer_response==="completed"?"Both reports recorded. The visit remains open for reconciliation; no payment has been released by this action.":"Review requested. The visit remains open for support."}</p>:
      audience==="provider"?(state.provider_reported?<p role="status" className="mt-2 text-sm">Your report is recorded. Awaiting the household's confirmation.</p>:<>
        <p className="mt-2 text-sm">If you are safe, have left the home and completed the cleaning, record your report. Do not return to the property for checkout.</p>
        <button type="button" className={buttonClass} disabled={busy} onClick={()=>void submit()}>I'm safe, I've left, and completed the service</button>
        <p className="mt-2 text-xs">If you need help, use completion assistance or Report Incident. For immediate danger call 911 when safe.</p>
      </>):<>
        <p className="mt-2 text-sm">Your CSP reports that the cleaning was completed but checkout was missed. Please independently confirm the service outcome.</p>
        <button type="button" className={buttonClass} disabled={busy} onClick={()=>void submit("completed")}>Yes, the service was completed</button>
        <button type="button" className={buttonClass} disabled={busy} onClick={()=>void submit("needs_review")}>Something needs attention</button>
      </>}
    {error?<p role="alert" className="mt-2 text-sm">Unable to confirm your latest submission. Refresh to check its status.</p>:null}
  </section>;
}
