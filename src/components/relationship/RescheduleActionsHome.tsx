import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { MutualRescheduleCard } from "@/components/relationship/MutualRescheduleCard";
import { supabase, isOfflinePreviewMode } from "@/lib/supabase";

export function RescheduleActionsHome({ audience }: { audience: "customer" | "provider" }) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    if (isOfflinePreviewMode) return;
    let active = true;
    let running = false;
    async function refresh() {
      if (running) return;
      running = true;
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user || !active) return;
        const { data, error } = await supabase.from("booking_reschedule_requests")
          .select("booking_id").eq("status", "pending")
          .eq(audience === "customer" ? "customer_id" : "provider_id", auth.user.id)
          .neq("requested_by", auth.user.id);
        if (active && !error) setIds([...new Set((data ?? []).map(row => String(row.booking_id)))]);
      } finally { running = false; }
    }
    const tick = () => { void refresh().catch(() => undefined); };
    tick();
    const timer = window.setInterval(tick, 15000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", tick); document.removeEventListener("visibilitychange", tick); };
  }, [audience]);
  if (!ids.length) return null;
  return <section className={audience === "customer" ? "mx-4 mt-4" : "mt-4"}>
    <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><CalendarClock size={18} /> Reschedule requests</h2>
    {ids.map(id => <MutualRescheduleCard key={id} bookingId={id} audience={audience} />)}
  </section>;
}
