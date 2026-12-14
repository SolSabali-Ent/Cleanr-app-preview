import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { AdminNotice, AdminPanel, AdminSecondaryButton, AdminSectionHeader, AdminStatStrip, AdminStatus, AdminTableShell } from "./AdminUi";

type ExceptionRow = {
  message_id: string;
  source_event_id: string | null;
  template_key: string;
  queue_status: "sending" | "sent" | "failed";
  reason: string;
  last_update: string;
};
type Snapshot = { checked_at: string; limit: number; at_limit: boolean; exceptions: ExceptionRow[] };

const labels: Record<string, string> = {
  missing_exact_attempt: "Missing linked attempt",
  accepted_receipt_requires_reconciliation: "Accepted receipt needs reconciliation",
  submission_uncertain: "Submission uncertain",
  suppressed_recipient: "Recipient suppressed",
  preflight_failed: "Preflight failed",
  preflight_or_submission_failed: "Preflight or submission failed",
  "email.bounced": "Bounced",
  "email.complained": "Complaint",
  "email.suppressed": "Provider suppression",
  "email.failed": "Delivery failed",
  delivery_failed: "Delivery failed",
  delivery_confirmation_missing: "Delivery confirmation missing",
  state_ineligible: "Milestone no longer eligible",
  state_verification_unavailable: "Current-state verification unavailable",
  operator_review: "Operator review",
};
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};

export function KinexEmailHealthPanel() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("admin-kinex-email-health", { body: {} });
      if (invokeError || !data || !Array.isArray(data.exceptions) || data.limit !== 100 ||
          typeof data.checked_at !== "string" || !Number.isFinite(Date.parse(data.checked_at))) throw Error("Health unavailable");
      setSnapshot(data as Snapshot);
    } catch {
      setError(true);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = snapshot?.exceptions ?? [];
  const missing = rows.filter(row => row.reason === "delivery_confirmation_missing").length;
  const held = rows.filter(row => row.queue_status === "sending").length;
  const other = rows.length - missing - held;

  return (
    <section className="space-y-3">
      <AdminSectionHeader title="Communication health" description="Kinex email exceptions and receipt reconciliation. Read-only; no send or retry actions."
        actions={<AdminSecondaryButton disabled={loading} onClick={() => void load()}>{loading ? "Refreshing…" : "Refresh"}</AdminSecondaryButton>} />
      {error ? <AdminNotice tone="warning">Kinex communication health is unavailable. {snapshot ? "Showing the last successful snapshot; these counts may be stale." : "No current counts are available."}</AdminNotice> : null}
      {snapshot ? <>
        <AdminStatStrip items={[
          { label: "Exceptions shown", value: snapshot.at_limit ? "100+" : rows.length, detail: "Oldest first · maximum 100 rows" },
          { label: "Missing confirmation", value: missing, detail: "Not proof of failed delivery" },
          { label: "Held submissions", value: held, detail: "No automatic resend" },
          { label: "Other exceptions", value: other, detail: "Failure, suppression or review" },
        ]} />
        <p className="text-xs text-slate-500">Snapshot: {formatDate(snapshot.checked_at)}{snapshot.at_limit ? " · Limit reached; counts describe this snapshot only." : ""}</p>
        {rows.length ? <AdminTableShell>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500"><tr>
                {["Communication", "Exception", "Queue state", "Last update", "Message ID"].map(label => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}
              </tr></thead>
              <tbody>{rows.map(row => <tr key={row.message_id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium text-slate-900">{row.template_key.replaceAll("_", " ")}</td>
                <td className="px-4 py-3 text-slate-700">{labels[row.reason] ?? "Operator review"}</td>
                <td className="px-4 py-3"><AdminStatus tone={row.queue_status === "failed" ? "danger" : "warning"}>{row.queue_status === "sent" ? "Provider accepted" : row.queue_status === "sending" ? "Held" : "Failed"}</AdminStatus></td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-500">{formatDate(row.last_update)}</td>
                <td className="px-4 py-3 font-mono text-slate-500 break-all">{row.message_id}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </AdminTableShell> : <AdminPanel padding="compact"><p className="text-xs text-slate-600">No email exceptions in this snapshot. This does not certify that every communication was delivered.</p></AdminPanel>}
      </> : loading ? <AdminPanel padding="compact"><p className="text-xs text-slate-500">Loading communication health…</p></AdminPanel> : null}
    </section>
  );
}
