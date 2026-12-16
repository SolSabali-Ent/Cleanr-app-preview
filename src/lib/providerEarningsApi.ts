import { supabase } from "./supabase";

export type ProviderEarningsBookingRow = {
  id: string;
  status: string;
  service_type: string;
  scheduled_start: string;
  scheduled_end: string | null;
  price_cents: number;
  platform_fee_cents: number | null;
  platform_fee_policy: string | null;
  platform_fee_rate_applied: number | null;
  platform_fee_basis_cents: number | null;
  priority_surcharge_cents: number | null;
  service_priority: string;
  priority_surcharge_rate: number | null;
  cancellation_fee_cents: number;
  cancellation_provider_compensation_cents: number;
  cancellation_platform_retained_cents: number;
  payout_approved_at: string | null;
  payout_hold_reason: string | null;
  payout_hold_cleared_at: string | null;
  payout_released: boolean;
  payout_released_at: string | null;
  payout_reversed_at: string | null;
  stripe_transfer_id: string | null;
  customer_id: string | null;
  address: unknown;
  updated_at: string;
  created_at: string;
  zip_code: string | null;
};

const PROVIDER_EARNINGS_SELECT =
  "id,status,service_type,scheduled_start,scheduled_end,price_cents,platform_fee_cents,platform_fee_policy,platform_fee_rate_applied,platform_fee_basis_cents,priority_surcharge_cents,service_priority,priority_surcharge_rate,cancellation_fee_cents,cancellation_provider_compensation_cents,cancellation_platform_retained_cents,payout_approved_at,payout_hold_reason,payout_hold_cleared_at,payout_released,payout_released_at,payout_reversed_at,stripe_transfer_id,customer_id,address,updated_at,created_at,zip_code";

function toInt(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function toNumberOrNull(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function rowToProviderEarningsBooking(row: Record<string, unknown>): ProviderEarningsBookingRow {
  return {
    id: String(row.id ?? ""),
    status: String(row.status ?? ""),
    service_type: String(row.service_type ?? ""),
    scheduled_start: String(row.scheduled_start ?? ""),
    scheduled_end: (row.scheduled_end as string | null) ?? null,
    price_cents: toInt(row.price_cents),
    platform_fee_cents: row.platform_fee_cents == null ? null : toInt(row.platform_fee_cents),
    platform_fee_policy: (row.platform_fee_policy as string | null) ?? null,
    platform_fee_rate_applied: toNumberOrNull(row.platform_fee_rate_applied),
    platform_fee_basis_cents: row.platform_fee_basis_cents == null ? null : toInt(row.platform_fee_basis_cents),
    priority_surcharge_cents: row.priority_surcharge_cents == null ? null : toInt(row.priority_surcharge_cents),
    service_priority: String(row.service_priority ?? "standard"),
    priority_surcharge_rate: toNumberOrNull(row.priority_surcharge_rate),
    cancellation_fee_cents: toInt(row.cancellation_fee_cents),
    cancellation_provider_compensation_cents: toInt(row.cancellation_provider_compensation_cents),
    cancellation_platform_retained_cents: toInt(row.cancellation_platform_retained_cents),
    payout_approved_at: (row.payout_approved_at as string | null) ?? null,
    payout_hold_reason: (row.payout_hold_reason as string | null) ?? null,
    payout_hold_cleared_at: (row.payout_hold_cleared_at as string | null) ?? null,
    payout_released: row.payout_released === true,
    payout_released_at: (row.payout_released_at as string | null) ?? null,
    payout_reversed_at: (row.payout_reversed_at as string | null) ?? null,
    stripe_transfer_id: (row.stripe_transfer_id as string | null) ?? null,
    customer_id: (row.customer_id as string | null) ?? null,
    address: row.address,
    updated_at: String(row.updated_at ?? ""),
    created_at: String(row.created_at ?? ""),
    zip_code: (row.zip_code as string | null) ?? null,
  };
}

export async function listProviderEarningsBookings(): Promise<ProviderEarningsBookingRow[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("bookings")
    .select(PROVIDER_EARNINGS_SELECT)
    .eq("provider_id", user.id)
    .order("scheduled_start", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(rowToProviderEarningsBooking);
}

export function isLateCancellationCompensation(row: ProviderEarningsBookingRow): boolean {
  return row.status === "cancelled" && row.cancellation_provider_compensation_cents > 0;
}

export function providerEarningCentsFromRow(row: ProviderEarningsBookingRow): number {
  if (isLateCancellationCompensation(row)) return row.cancellation_provider_compensation_cents;
  return row.price_cents - (row.platform_fee_cents ?? 0);
}

function isUnreleasedEarning(row: ProviderEarningsBookingRow): boolean {
  if (row.payout_released === true) return false;
  return isLateCancellationCompensation(row) || ["completed_by_provider", "confirmed", "completed"].includes(row.status);
}

export function isProviderHeldEarning(row: ProviderEarningsBookingRow): boolean {
  return isUnreleasedEarning(row) && Boolean(row.payout_hold_reason);
}

export function isProviderPendingEarning(row: ProviderEarningsBookingRow): boolean {
  return isUnreleasedEarning(row) && !row.payout_hold_reason;
}

export function hasCurrentPayoutApproval(row: ProviderEarningsBookingRow): boolean {
  if (!row.payout_approved_at || row.payout_hold_reason) return false;
  if (!row.payout_hold_cleared_at) return true;
  return Date.parse(row.payout_approved_at) >= Date.parse(row.payout_hold_cleared_at);
}

export function isProviderPaidEarning(row: ProviderEarningsBookingRow): boolean {
  if (isLateCancellationCompensation(row)) return row.payout_released === true;
  return row.payout_released === true && ["completed_by_provider", "confirmed", "completed"].includes(row.status);
}
