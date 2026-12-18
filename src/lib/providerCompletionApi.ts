import type { Booking } from "../domain/booking";
import { supabase } from "./supabase";
import { rowToBooking } from "./bookingApi";

export type ProviderDepartureResult = {
  completed: boolean;
  distanceMeters: number | null;
  departureThresholdMeters: number | null;
  booking: Booking | null;
};

function asBooking(data: unknown, bookingId: string): Booking {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("No booking returned");
  const row = data as Record<string, unknown>;
  if (row.id !== bookingId || typeof row.status !== "string" ||
      typeof row.scheduled_start !== "string" || typeof row.price_cents !== "number") {
    throw new Error("Unexpected booking response");
  }
  return rowToBooking(row);
}

export async function finishProviderService(
  bookingId: string,
  lat: number,
  lon: number
): Promise<Booking> {
  const { data, error } = await supabase.rpc("finish_service_as_provider", {
    p_booking_id: bookingId,
    p_lat: lat,
    p_lon: lon,
  });
  if (error) throw error;
  return asBooking(data, bookingId);
}

export async function verifyProviderDeparture(
  bookingId: string,
  lat: number,
  lon: number
): Promise<ProviderDepartureResult> {
  const { data, error } = await supabase.rpc("verify_provider_departure_as_provider", {
    p_booking_id: bookingId,
    p_lat: lat,
    p_lon: lon,
  });
  if (error) throw error;

  const row = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const distance = row.distance_meters == null ? NaN : Number(row.distance_meters);
  const threshold = row.departure_threshold_meters == null ? NaN : Number(row.departure_threshold_meters);
  return {
    completed: row.completed === true,
    distanceMeters: Number.isFinite(distance) ? distance : null,
    departureThresholdMeters: Number.isFinite(threshold) ? threshold : null,
    booking: row.booking && typeof row.booking === "object" ? asBooking(row.booking, bookingId) : null,
  };
}
