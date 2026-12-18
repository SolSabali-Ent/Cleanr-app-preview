import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, RefreshCw } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { listMyHouseholdContinuity } from "@/lib/serviceRelationshipApi";
import { listMyRecurringCleaningPlans } from "@/lib/recurringCleaningApi";
import { isCurrentProviderWork } from "@/lib/bookingServiceDay";
import { cspRouteForContext } from "@/lib/contextualRoutes";
import { isOfflinePreviewMode, supabase } from "@/lib/supabase";
import type { Booking } from "@/domain/booking";
import type { ProviderHouseholdRelationshipSummary } from "@/domain/serviceRelationship";
import type { RecurringCleaningPlan } from "@/lib/recurringCleaningApi";
import { CSP_BACKGROUND, CSP_PRIMARY_BUTTON, CSP_TEXT_PRIMARY, CSP_TEXT_SECONDARY } from "@/theme/cspTheme";

type ClientVisit = Pick<Booking, "id" | "provider_id" | "customer_id" | "status" | "scheduled_start" | "service_timezone"> & { service_relationship_id: string | null };

type Client = {
  household: ProviderHouseholdRelationshipSummary;
  name: string;
  visit: ClientVisit | null;
  plan: RecurringCleaningPlan | null;
};

function formatDate(value: string | null | undefined, timeZone = "America/New_York") {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleDateString(undefined, { timeZone, month: "short", day: "numeric", year: "numeric" });
  } catch {
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }
}

function originLabel(origin: string | undefined) {
  if (origin === "provider_brought") return "Relationship you brought";
  if (origin === "booking_history" || origin === "customer_selection") return "Connected through Cleanr";
  return "Established relationship";
}

async function loadClients(): Promise<Client[]> {
  if (isOfflinePreviewMode) return [];
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error("Sign in again to view your clients.");
  const providerId = auth.user.id;
  const [households, bookingResult, plans, directory] = await Promise.all([
    listMyHouseholdContinuity(),
    supabase.from("bookings").select("id,provider_id,customer_id,status,scheduled_start,service_timezone,service_relationship_id").eq("provider_id", providerId).in("status", ["accepted", "in_progress", "completed_by_provider", "confirmed", "disputed"]).order("scheduled_start", { ascending: true }),
    listMyRecurringCleaningPlans(),
    supabase.rpc("get_my_relationship_message_directory"),
  ]);
  if (bookingResult.error) throw new Error("Could not load client visits. Please try again.");
  const bookings = (bookingResult.data ?? []) as ClientVisit[];
  if (directory.error) throw new Error("Could not load household names. Please try again.");
  const names = new Map(
    ((directory.data ?? []) as Array<{ service_relationship_id: string; counterpart_id: string; counterpart_name: string }>)
      .map(row => [row.service_relationship_id, row] as const)
  );
  return households.flatMap(household => {
    const relationship = household.relationship;
    // Booking-history fallback is not an established relationship.
    if (!relationship || relationship.providerId !== providerId || relationship.status === "ended") return [];
    const name = names.get(relationship.id);
    const visits = bookings.filter(booking =>
      booking.provider_id === providerId && booking.customer_id === household.customerId &&
      booking.service_relationship_id === relationship.id
    );
    const visit = visits.find(booking => isCurrentProviderWork(booking)) ?? visits.at(-1) ?? null;
    const plan = plans.find(plan => plan.customerId === household.customerId &&
      plan.preferredProviderId === providerId && plan.status !== "ended") ?? null;
    return [{ household, name: name?.counterpart_id === household.customerId ? name.counterpart_name : "Cleanr household", visit, plan }];
  });
}

export default function MyClientsScreen() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const go = (path: string) => navigate(cspRouteForContext(pathname, path));
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void loadClients().then(rows => {
      if (active) setClients(rows);
    }).catch(err => {
      if (active) {
        setClients([]);
        setError(err instanceof Error ? err.message : "Could not load your clients.");
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);

  return (
    <div className="min-h-screen px-4 pb-24 pt-6" style={{ backgroundColor: CSP_BACKGROUND, color: CSP_TEXT_PRIMARY }}>
      <button type="button" onClick={() => go("/csp/dashboard/profile")} className="mb-5 flex items-center gap-2 text-sm" style={{ color: CSP_TEXT_SECONDARY }}>
        <ArrowLeft size={16} /> Profile
      </button>
      <header className="mb-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">My Clients</h1>
          <button type="button" onClick={refresh} disabled={loading} className="flex items-center gap-1.5 text-xs disabled:opacity-50" style={{ color: CSP_TEXT_SECONDARY }}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
        <p className="mt-2 text-sm leading-6" style={{ color: CSP_TEXT_SECONDARY }}>The households you have an established relationship with, their visits, and recurring arrangements.</p>
        <div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold" style={{ color: CSP_PRIMARY_BUTTON }}>
          <button type="button" onClick={() => go("/csp/dashboard/existing-clients")}>Invite an existing client</button>
          <button type="button" onClick={() => go("/csp/dashboard/relationships")}>Relationship messages &amp; history</button>
        </div>
      </header>
      {loading ? <p className="py-5 text-sm" style={{ color: CSP_TEXT_SECONDARY }}>Loading your clients…</p> :
        error ? <div role="alert" className="border-y border-white/10 py-5 text-sm"><p className="text-red-300">{error}</p><button type="button" onClick={refresh} className="mt-3 underline">Try again</button></div> :
        clients.length === 0 ? <div className="border-y border-white/10 py-5"><p className="text-sm font-semibold">No established clients yet.</p><p className="mt-1 text-xs leading-5" style={{ color: CSP_TEXT_SECONDARY }}>Accepted relationships appear here. Invitations that are still waiting stay in Existing client.</p></div> :
        <div className="space-y-3">
          {clients.map(({ household, name, visit, plan }) => {
            const relationship = household.relationship!;
            const upcoming = visit && isCurrentProviderWork(visit);
            const date = upcoming && visit ? formatDate(visit.scheduled_start, visit.service_timezone ?? undefined) : null;
            const last = formatDate(household.lastServedAt);
            return (
              <article key={relationship.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><h2 className="break-words text-base font-semibold">{name}</h2><p className="mt-1 text-xs" style={{ color: CSP_TEXT_SECONDARY }}>{originLabel(relationship.origin)}</p></div>
                  <span className="text-xs capitalize" style={{ color: relationship.status === "active" ? CSP_PRIMARY_BUTTON : CSP_TEXT_SECONDARY }}>{relationship.status}</span>
                </div>
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between gap-3"><dt style={{ color: CSP_TEXT_SECONDARY }}>Services together</dt><dd>{household.completedServicesCount}</dd></div>
                  <div className="flex justify-between gap-3"><dt style={{ color: CSP_TEXT_SECONDARY }}>Last service</dt><dd>{last ?? "Not yet recorded"}</dd></div>
                  <div className="flex justify-between gap-3"><dt style={{ color: CSP_TEXT_SECONDARY }}>Current visit</dt><dd>{date ?? "None scheduled"}</dd></div>
                  <div className="flex justify-between gap-3"><dt style={{ color: CSP_TEXT_SECONDARY }}>Recurring arrangement</dt><dd>{plan ? `${plan.cadence}${plan.status === "paused" ? " · paused" : ""}` : relationship.kind === "recurring" ? "Recurring relationship" : "No active plan shown"}</dd></div>
                </dl>
                {visit ? <button type="button" onClick={() => go(`/csp/dashboard/jobs/${visit.id}`)} className="mt-4 flex w-full items-center justify-between border-t border-white/10 pt-3 text-left text-xs font-semibold" style={{ color: CSP_PRIMARY_BUTTON }}>
                  {upcoming ? "Open current visit" : "Open latest visit"} <ArrowRight size={16} />
                </button> : null}
              </article>
            );
          })}
        </div>
      }
    </div>
  );
}
