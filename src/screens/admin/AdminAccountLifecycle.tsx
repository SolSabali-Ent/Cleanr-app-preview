import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { AdminPage, AdminPageHeader, AdminPanel, AdminNotice, AdminSearchField, AdminSecondaryButton, AdminStatus } from "./AdminUi";

type Account = { user_id: string; email: string | null; full_name: string | null; primary_role: string | null; has_admin_authority: boolean };
type Count = { label: string; category: string; count: number };
export function AdminAccountLifecycle() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Account | null>(null);
  const [counts, setCounts] = useState<Count[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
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
        const {data,error}=await supabase.rpc("admin_inspect_account_dependencies", {p_user_id:userId});
        if (!active) return;
        if (error) {setError(error.message);return;}
        setCounts((data ?? []) as Count[]);
      } catch {
        if (active) setError("Dependency report unavailable.");
      }
    }
    void inspect();
    return ()=>{active=false;};
  },[selected]);
  function refresh() {
    setLoading(true);
    setError(null);
    setAccounts([]);
    setSelected(null);
    setCounts([]);
    setRevision(n=>n+1);
  }
  function selectAccount(account: Account) {
    if (selected?.user_id===account.user_id) return;
    setCounts([]);
    setError(null);
    setSelected(account);
  }
  const filtered=accounts.filter(a=>[a.email,a.full_name,a.user_id,a.primary_role].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
  return <AdminPage>
    <AdminPageHeader eyebrow="People" title="Account lifecycle" description="Inspect account dependencies before making a lifecycle decision. This first release is read-only." actions={<AdminSecondaryButton onClick={refresh}>Refresh</AdminSecondaryButton>}/>
    <AdminNotice tone="warning">Server-side inspection covers known local dependencies. It does not establish deletion clearance or verify external Stripe or Kinex records, legal retention requirements, or future schema dependencies. No account changes are available here yet.</AdminNotice>
    {error && <AdminNotice tone="danger">{error}</AdminNotice>}
    <div className="grid grid-cols-[minmax(280px,1fr)_minmax(340px,1fr)] gap-5">
      <AdminPanel>
        <AdminSearchField value={search} onChange={setSearch} placeholder="Search name, email, ID or role"/>
        <div className="mt-4 divide-y divide-slate-200">
          {loading ? <p className="text-sm text-slate-500">Loading accounts…</p> : filtered.map(a=><button type="button" key={a.user_id} onClick={()=>selectAccount(a)} className={`block w-full rounded-lg px-3 py-3 text-left hover:bg-slate-50 ${selected?.user_id===a.user_id?"bg-slate-100":""}`}>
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
          <div className="mt-4 divide-y divide-slate-200">
            {counts.length===0?<p className="text-sm text-slate-500">{error?"Report unavailable. Refresh and select the account again.":"Inspecting…"}</p>:counts.map(c=><div key={c.label} className="flex justify-between gap-3 py-3 text-sm"><div><p>{c.label}</p><p className="text-xs capitalize text-slate-500">{c.category}</p></div><AdminStatus tone={c.count>0?(c.category==="blocker"||c.category==="protected"?"danger":"warning"):"neutral"}>{c.count}</AdminStatus></div>)}
          </div>
          <p className="mt-5 text-sm text-slate-600">Suspension, archival and permanent deletion will require a separately implemented server-side lifecycle workflow, including session revocation, retention review and audit evidence.</p>
        </>}
      </AdminPanel>
    </div>
  </AdminPage>;
}
