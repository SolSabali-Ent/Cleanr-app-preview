// Run from the repository root: node --test scripts/provider-held-earnings.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/providerEarningsApi.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exports = {};
runInNewContext(compiled, { exports, require: (name) => {
  assert.equal(name, "./supabase");
  return { supabase: {} };
} });
const { isProviderPendingEarning: pending, isProviderHeldEarning: held, isProviderPaidEarning: paid, providerEarningCentsFromRow: cents, hasCurrentPayoutApproval: approved } = exports;
const row = (changes = {}) => ({
  status: "confirmed", price_cents: 13375, platform_fee_cents: 2675,
  cancellation_provider_compensation_cents: 0, payout_released: false,
  payout_hold_reason: null, payout_hold_cleared_at: null, payout_approved_at: null, ...changes,
});

test("prior sandbox earnings are retained separately, not pending", () => {
  const reason = "legacy_sandbox_stripe_account_cutover";
  const rows = [row({ payout_hold_reason: reason }), row({ status: "cancelled", cancellation_provider_compensation_cents: 6250, payout_hold_reason: reason })];
  assert.equal(rows.filter(pending).length, 0);
  assert.equal(rows.filter(held).reduce((sum, r) => sum + cents(r), 0), 16950);
});
test("ordinary held and pending earnings are exclusive; released history stays released", () => {
  const rows = [row(), row({ payout_hold_reason: "dispute" }), row({ payout_released: true }), row({ status: "accepted" }), row({ status: "cancelled" })];
  assert.deepEqual(rows.map(r => [pending(r), held(r), paid(r)]), [
    [true, false, false], [false, true, false], [false, false, true], [false, false, false], [false, false, false],
  ]);
});
test("an old approval cannot survive a later hold clearance", () => {
  const payout_approved_at = "2026-12-15T10:00:00Z";
  assert.equal(approved(row({ payout_approved_at })), true);
  assert.equal(approved(row({ payout_approved_at, payout_hold_reason: "dispute" })), false);
  assert.equal(approved(row({ payout_approved_at, payout_hold_cleared_at: "2026-12-15T11:00:00Z" })), false);
  assert.equal(approved(row({ payout_approved_at, payout_hold_cleared_at: "2026-12-15T09:00:00Z" })), true);
});
