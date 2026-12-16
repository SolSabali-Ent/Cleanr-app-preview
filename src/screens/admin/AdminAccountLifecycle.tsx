import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { AdminPage, AdminPageHeader, AdminPanel, AdminNotice, AdminSearchField, AdminSecondaryButton, AdminStatus } from "./AdminUi";

type Account = { user_id: string; email: string | null; full_name: string | null; primary_role: string | null; has_admin_authority: boolean };
type Classification = { classification: string; version: string; reason: string | null; changed_at: string | null };
const classifications = ["unclassified", "internal_test", "operational", "mixed_use"];
type WorkHold = { held: boolean; version: string; reason: string | null; changed_at: string | null };
type Count = { label: string; category: string; count: number };
export function AdminAccountLifecycle() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Account | null>(null);
  const [counts, setCounts] = useState<Count[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [classification, setClassification] = useState<Classification | null>(null);
  const [nextClass, setNextClass] = useState("unclassified");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [workHold, setWorkHold] = useState<WorkHold | null>(null);
  const [holdReason, setHoldReason] = useState("");
  useEffect(() => {
    let active = true;
    async function loadAccounts() {
      try {
        const {data,error}=await supabase.rpc("admin_list_platform_admin_candidates");
        if (!active) return;
        if (error) setError(error.message);
        else setAccounts((data ?? []) as Account[]);
      } catch {
        if (active) setError("Account directory unavailable.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadAccounts();
    return () => { active = false; };
  }, [revision]);
  useEffect(() => {
    let active = true;
    if (!selected) return;
    const userId = selected.user_id;
    async function inspect() {
      try {
        const [{data,error}, classificationResult]=await Promise.all([supabase.rpc("admin_inspect_account_dependencies", {p_user_id:userId}),supabase.rpc("admin_get_account_classification",{p_user_id:userId})]);
        if (!active) return;
        if (error) {setError(error.message);return;}
        setCounts((data ?? []) as Count[]);
        if (classificationResult.error) {setError(classificationResult.error.message);return;}
        const current=(classificationResult.data as Classification[] | null)?.[0];
        if (!current) {setError("Classification unavailable.");return;}
        setClassification(current);setNextClass(current.classification);
        if (selected?.primary_role==="csp" && !selected.has_admin_authority) {
          const holdResult=await supabase.rpc("admin_get_provider_work_hold",{p_provider_id:userId});
          if (!active) return;
          if (holdResult.error) {setError(holdResult.error.message);return;}
          setWorkHold((holdResult.data as WorkHold[] | null)?.[0] ?? null);
        }
      } catch {
        if (active) setError("Dependency report unavailable.");
      }
    }
    void inspect();
    return ()=>{active=false;};
  },[selected]);
  async function saveClassification() {
    if (!selected || !classification || saving || reason.trim().length<5 || nextClass===classification.classification) return;
    setSaving(true);setError(null);
    try {
      const {data,error}=await supabase.rpc("admin_set_account_classification",{p_user_id:selected.user_id,p_classification:nextClass,p_reason:reason.trim(),p_expected_version:classification.version});
      if(error){setError(error.message);return;}
      const current=(data as Classification[] | null)?.[0];
      if(!current){setError("Classification result unavailable. Refresh.");return;}
      setClassification(current);setNextClass(current.classification);setReason("");
    } catch {setError("Unable to save classification. Refresh before retrying.");} finally {setSaving(false);}
  }
  async function saveWorkHold() {
    if (!selected || selected.has_admin_authority || selected.primary_role!=="csp" || !workHold || saving || holdReason.trim().length<5) return;
    const held=!workHold.held;
    if (!window.confirm(held?"Block new CSP work? Existing commitments must be resolved first. This does not suspend sign-in or change earned payouts.":"Remove this new-work hold? Existing marketplace and provider eligibility rules still apply.")) return;
    setSaving(true);setError(null);
    try {
      const {data,error}=await supabase.rpc("admin_set_provider_work_hold",{p_provider_id:selected.user_id,p_held:held,p_reason:holdReason.trim(),p_expected_version:workHold.version});
      if(error){setError(error.message);return;}
      const current=(data as WorkHold[] | null)?.[0];
      if(!current){setError("Work hold result unavailable. Refresh.");return;}
      setWorkHold(current);setHoldReason("");
    } catch {setError("Unable to update work hold. Refresh before retrying.");} finally {setSaving(false);}
  }
  function refresh() {
    if(saving)return;
    setClassification(null);setReason("");setWorkHold(null);setHoldReason("");
    setLoading(true);
    setError(null);
    setAccounts([]);
    setSelected(null);
    setCounts([]);
    setRevision(n=>n+1);
  }
  function selectAccount(account: Account) {
    if (saving || selected?.user_id===account.user_id) return;
    setClassification(null);setReason("");setWorkHold(null);setHoldReason("");
    setCounts([]);
    setError(null);
    setSelected(account);
  }
  const filtered=accounts.filter(a=>[a.email,a.full_name,a.user_id,a.primary_role].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
  return <AdminPage>
    <AdminPageHeader eyebrow="People" title="Account lifecycle" description="Inspect account dependencies before making a lifecycle decision. Review dependencies and record account purpose." actions={<AdminSecondaryButton disabled={saving} onClick={refresh}>Refresh</AdminSecondaryButton>}/>
    <AdminNotice tone="warning">Server-side inspection covers known local dependencies. It does not establish deletion clearance or verify external Stripe or Kinex records, legal retention requirements, or future schema dependencies. Classification does not change account access, communication eligibility or metrics.</AdminNotice>
    {error && <AdminNotice tone="danger">{error}</AdminNotice>}
    <div className="grid grid-cols-[minmax(280px,1fr)_minmax(340px,1fr)] gap-5">
      <AdminPanel>
        <AdminSearchField value={search} onChange={setSearch} placeholder="Search name, email, ID or role"/>
        <div className="mt-4 divide-y divide-slate-200">
          {loading ? <p className="text-sm text-slate-500">Loading accounts…</p> : filtered.map(a=><button type="button" key={a.user_id} disabled={saving} onClick={()=>selectAccount(a)} className={`block w-full rounded-lg px-3 py-3 text-left hover:bg-slate-50 ${selected?.user_id===a.user_id?"bg-slate-100":""}`}>
            <p className="break-all text-sm font-semibold">{a.full_name||a.email||a.user_id}</p>
            <p className="break-all text-xs text-slate-500">{a.email}</p>
            <AdminStatus tone={a.has_admin_authority?"warning":"neutral"}>{a.has_admin_authority?"Protected admin":a.primary_role??"Account"}</AdminStatus>
          </button>)}
          {!loading && !filtered.length && <p className="py-4 text-sm text-slate-500">No matching accounts.</p>}
        </div>
      </AdminPanel>
      <AdminPanel>
        {!selected ? <p className="text-sm text-slate-500">Select an account to inspect its server-side dependency report.</p> : <>
          <h2 className="text-lg font-semibold">{selected.full_name||selected.email||selected.user_id}</h2>
          <p className="break-all text-xs text-slate-500">{selected.user_id}</p>
          {selected.has_admin_authority && <div className="mt-3"><AdminNotice tone="warning">Administrator account. Protected from ordinary lifecycle actions.</AdminNotice></div>}
          {classification && <section className="mt-4 space-y-2 rounded-lg border border-slate-200 p-3">
            <h3 className="font-semibold text-sm">Account classification</h3>
            <p className="text-xs text-slate-500">Current: {classification.classification.replace(/_/g," ")}. Classification records intent only.</p>
            {classification.reason && <p className="text-xs text-slate-500">Last reason: {classification.reason}</p>}
            <label className="block text-xs">Purpose<select className="mt-1 block w-full rounded border border-slate-300 p-2" value={nextClass} disabled={saving} onChange={e=>setNextClass(e.target.value)}>{classifications.map(c=><option key={c} value={c}>{c.replace(/_/g," ")}</option>)}</select></label>
            <label className="block text-xs">Reason (no personal details)<input className="mt-1 block w-full rounded border border-slate-300 p-2" value={reason} maxLength={300} disabled={saving} onChange={e=>setReason(e.target.value)}/></label>
            <AdminSecondaryButton disabled={saving || nextClass===classification.classification || reason.trim().length<5} onClick={()=>void saveClassification()}>{saving?"Saving…":"Save classification"}</AdminSecondaryButton>
          </section>}
          <div className="mt-4 divide-y divide-slate-200">
            {counts.length===0?<p className="text-sm text-slate-500">{error?"Report unavailable. Refresh and select the account again.":"Inspecting…"}</p>:counts.map(c=><div key={c.label} className="flex justify-between gap-3 py-3 text-sm"><div><p>{c.label}</p><p className="text-xs capitalize text-slate-500">{c.category}</p></div><AdminStatus tone={c.category==="access"?"info":c.count>0?(c.category==="blocker"||c.category==="protected"?"danger":"warning"):"neutral"}>{c.count}</AdminStatus></div>)}
          </div>
          {workHold && !selected.has_admin_authority && <section className="mt-5 space-y-2 rounded-lg border border-slate-200 p-3">
            <h3 className="text-sm font-semibold">CSP new-work hold</h3>
            <AdminStatus tone={workHold.held?"warning":"neutral"}>{workHold.held?"New work held":"No administrator work hold"}</AdminStatus>
            <p className="text-xs leading-5 text-slate-600">Blocks new assignments in marketplace and relationship lanes. Existing sign-in, payout and fulfillment rules remain unchanged. Resolve open commitments before placing a hold.</p>
            {workHold.reason && <p className="text-xs text-slate-500">Last reason: {workHold.reason}</p>}
            <label className="block text-xs">Reason (no personal details)<input className="mt-1 block w-full rounded border border-slate-300 p-2" value={holdReason} maxLength={300} disabled={saving} onChange={e=>setHoldReason(e.target.value)}/></label>
            <AdminSecondaryButton disabled={saving || holdReason.trim().length<5} onClick={()=>void saveWorkHold()}>{saving?"Saving…":workHold.held?"Remove new-work hold":"Place new-work hold"}</AdminSecondaryButton>
          </section>}
          <section className="mt-5 space-y-2 rounded-lg border border-slate-200 p-3">
            <h3 className="text-sm font-semibold">Suspension readiness</h3>
            <p className="text-xs leading-5 text-slate-600">The access rows above distinguish a sign-in ban from CSP marketplace access. Neither alone proves that existing sessions, bookings, payment obligations or communication eligibility are resolved.</p>
            <AdminNotice tone="warning">Full suspension and restoration are not yet available. Review outstanding service commitments and earned payouts before changing access. Existing marketplace controls are managed in Operations.</AdminNotice>
          </section>
        </>}
      </AdminPanel>
    </div>
  </AdminPage>;
}
