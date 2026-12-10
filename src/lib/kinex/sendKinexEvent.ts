export type SendKinexEventParams = {
  event_type: string;
  person_id: string;
  occurred_at: string;
  payload?: Record<string, unknown>;
};

/**
 * Browser-to-Kinex forwarding is disabled for the Founding Circle MVP.
 * Durable lifecycle events use the server-side outbox. Do not expose
 * producer credentials through VITE_* or accept browser identity assertions.
 * Retain the call contract until authenticated funnel forwarding is approved.
 */
export async function sendKinexEvent(_params: SendKinexEventParams): Promise<unknown | null> {
  return null;
}
