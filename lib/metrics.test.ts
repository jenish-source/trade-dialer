import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMetrics, quartiles } from "./metrics.ts";

const H = 3_600_000;
const base = Date.parse("2026-11-01T09:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

test("quartiles use nearest rank", () => {
  assert.deepEqual(quartiles([4, 8, 20, 120]), { q1: 4, q2: 8, q3: 20, max: 120, avg: 38 });
  assert.equal(quartiles([]), null);
});

test("funnel, dial attempts, follow-ups, recovery and closing", () => {
  const leads = [
    { id: "a", created_at: iso(base), source: "meta" as const },          // picked up on 2nd dial, booked on follow-up 1, showed, won
    { id: "b", created_at: iso(base), source: "meta" as const },          // never answers 2 dials
    { id: "c", created_at: iso(base), source: "meta" as const },          // never called
    { id: "d", created_at: iso(base), source: "inbound_call" as const },  // inbound, booked on first contact, cancelled, recovered
  ];
  const call = (lead_id: string, h: number, answered: boolean, dur = answered ? 120 : 20, direction: "outbound" | "inbound" = "outbound") =>
    ({ lead_id, direction, answered, duration_sec: dur, started_at: iso(base + h * H) });
  const calls = [
    call("a", 0.1, false), call("a", 5, true), call("a", 30, true),
    call("b", 0.2, false), call("b", 4, false),
    call("d", 0, true, 200, "inbound"), call("d", 24 * 3, false), call("d", 24 * 4, true),
  ];
  const appointments = [
    { lead_id: "a", booked_at: iso(base + 30.05 * H), scheduled_for: iso(base + 72 * H), status: "showed" as const, cancelled_at: null },
    { lead_id: "d", booked_at: iso(base + 0.05 * H), scheduled_for: iso(base + 48 * H), status: "cancelled" as const, cancelled_at: iso(base + 40 * H) },
    { lead_id: "d", booked_at: iso(base + 96.1 * H), scheduled_for: iso(base + 120 * H), status: "scheduled" as const, cancelled_at: null },
  ];
  const deals = [{ lead_id: "a", status: "won" as const, amount_collected: 6000, closed_at: iso(base + 72 * H + 5 * 24 * H) }];
  const m = computeMetrics({
    leads, calls, appointments, deals, stageChanges: [], adSpend: 1500,
    now: base + 60 * 24 * H, pickupMinSeconds: 20, recoveryWindowDays: 28,
  });
  assert.deepEqual(m.funnel, { leads: 4, pickups: 2, bookings: 2, shows: 1, closes: 1 });
  assert.equal(m.cash, 6000);
  assert.equal(m.roas, 4);
  assert.equal(m.pickup.neverCalled, 1);
  assert.deepEqual(m.pickup.dial[0], { attempt: 1, eligible: 3, called: 2, pickups: 0 });
  assert.deepEqual(m.pickup.dial[1], { attempt: 2, eligible: 2, called: 2, pickups: 1 });
  assert.deepEqual(m.pickup.dial[2], { attempt: 3, eligible: 1, called: 0, pickups: 0 });
  assert.deepEqual(m.meeting.booking[0], { step: 0, eligible: 2, called: 2, booked: 1 });
  assert.deepEqual(m.meeting.booking[1], { step: 1, eligible: 1, called: 1, booked: 1 });
  assert.deepEqual(m.meeting.booking[2], { step: 2, eligible: 0, called: 0, booked: 0 });
  assert.deepEqual(m.meeting.outcome, { scheduled: 1, showed: 1, cancelled: 0, no_show: 0 });
  assert.deepEqual(m.recovery, { cohort: 1, recovered: 1, dials: 2 });
  assert.equal(m.closing.avgCycleDays, 5);
});
