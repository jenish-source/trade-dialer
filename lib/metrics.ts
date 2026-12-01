// Pure dashboard calculations. No imports at runtime so it can be unit tested with plain Node.
import type { Appointment, Call, Deal, Lead } from "./types";

export type StageChange = { lead_id: string; to_stage: string | null; occurred_at: string };

export type MetricsInput = {
  leads: Pick<Lead, "id" | "created_at" | "source">[];
  calls: Pick<Call, "lead_id" | "direction" | "answered" | "duration_sec" | "started_at">[];
  appointments: Pick<Appointment, "lead_id" | "booked_at" | "scheduled_for" | "status" | "cancelled_at">[];
  deals: Pick<Deal, "lead_id" | "status" | "amount_collected" | "closed_at">[];
  stageChanges: StageChange[];
  adSpend: number;
  now: number;
  pickupMinSeconds: number;
  recoveryWindowDays: number;
};

export type Quartiles = { q1: number; q2: number; q3: number; max: number; avg: number } | null;

const MIN = 60_000;
const DAY = 86_400_000;
const t = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);

export function quartiles(values: number[]): Quartiles {
  if (!values.length) return null;
  const a = [...values].sort((x, y) => x - y);
  const q = (p: number) => a[Math.max(0, Math.ceil(p * a.length) - 1)];
  return { q1: q(0.25), q2: q(0.5), q3: q(0.75), max: a[a.length - 1], avg: a.reduce((s, v) => s + v, 0) / a.length };
}

function groupBy<T extends { lead_id: string }>(rows: T[]) {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const list = m.get(r.lead_id);
    if (list) list.push(r);
    else m.set(r.lead_id, [r]);
  }
  return m;
}

export function computeMetrics(input: MetricsInput) {
  const { leads, now, pickupMinSeconds } = input;
  const window = input.recoveryWindowDays * DAY;
  const callsBy = groupBy([...input.calls].sort((a, b) => t(a.started_at) - t(b.started_at)));
  const apptsBy = groupBy([...input.appointments].sort((a, b) => t(a.booked_at) - t(b.booked_at)));
  const dealsBy = groupBy(input.deals);
  const dropsBy = groupBy(
    input.stageChanges
      .filter((s) => s.to_stage === "lost" || s.to_stage === "unqualified")
      .sort((a, b) => t(a.occurred_at) - t(b.occurred_at)),
  );
  const isPickup = (c: MetricsInput["calls"][number]) => c.answered && c.duration_sec >= pickupMinSeconds;

  let pickups = 0, bookings = 0, shows = 0, closes = 0, cash = 0;
  let neverCalled = 0;
  const outboundLeads = leads.filter((l) => l.source !== "inbound_call");
  const response: number[] = [];
  const dial = [1, 2, 3, 4, 5].map((k) => ({ attempt: k, eligible: 0, called: 0, pickups: 0 }));
  const booking = [0, 1, 2, 3].map((k) => ({ step: k, eligible: 0, called: 0, booked: 0 }));
  const gaps: number[] = [];
  const outcome = { scheduled: 0, showed: 0, cancelled: 0, no_show: 0 };
  let cohort = 0, recovered = 0, recoveryDials = 0;
  const cycles: number[] = [];

  for (const lead of leads) {
    const calls = callsBy.get(lead.id) ?? [];
    const appts = apptsBy.get(lead.id) ?? [];
    const deals = dealsBy.get(lead.id) ?? [];
    const outbound = calls.filter((c) => c.direction === "outbound");
    const pickupCall = calls.find(isPickup);
    const pickupAt = pickupCall ? t(pickupCall.started_at) : NaN;
    if (pickupCall) pickups++;

    // Pickup performance (leads we have to call out to)
    if (lead.source !== "inbound_call") {
      if (outbound.length) response.push((t(outbound[0].started_at) - t(lead.created_at)) / MIN);
      else neverCalled++;
      // Outbound calls up to and including the first pickup
      const preCalls: typeof outbound = [];
      for (const c of outbound) {
        preCalls.push(c);
        if (isPickup(c)) break;
      }
      for (const row of dial) {
        const k = row.attempt;
        const prior = preCalls.slice(0, k - 1);
        const eligible = prior.length === k - 1 && !prior.some(isPickup);
        if (!eligible) continue;
        row.eligible++;
        const call = preCalls[k - 1];
        if (call) {
          row.called++;
          if (isPickup(call)) row.pickups++;
        }
      }
    }

    // Booking follow-ups: step 0 is the pickup call, step k is the k-th outbound call after it
    if (pickupCall) {
      const firstBooked = appts.length ? t(appts[0].booked_at) : Infinity;
      const dropAt = (dropsBy.get(lead.id) ?? []).map((d) => t(d.occurred_at)).find((x) => x >= pickupAt) ?? Infinity;
      const end = Math.min(firstBooked, dropAt);
      // Follow-up calls made after the pickup, up to the booking or drop-out
      const n = outbound.filter((c) => t(c.started_at) > pickupAt && t(c.started_at) <= end).length;
      const outcomeStep = end < Infinity ? n : -1;
      const bookedStep = firstBooked < Infinity && firstBooked <= dropAt ? n : -1;
      for (const row of booking) {
        const k = row.step;
        const eligible = k === 0 || (k - 1 <= n && outcomeStep !== k - 1);
        if (!eligible) continue;
        row.eligible++;
        if (k <= n) row.called++;
        if (bookedStep === k) row.booked++;
      }
    }

    // Meetings
    if (appts.length) {
      bookings++;
      gaps.push((t(appts[0].scheduled_for) - t(appts[0].booked_at)) / DAY);
      const latest = appts[appts.length - 1];
      outcome[latest.status]++;
    }
    if (appts.some((a) => a.status === "showed")) shows++;

    // Cancellation recovery: cancellations at least one full window old
    const firstCancel = appts.find((a) => a.status === "cancelled" && a.cancelled_at && t(a.cancelled_at) <= now - window);
    if (firstCancel) {
      const c0 = t(firstCancel.cancelled_at);
      cohort++;
      if (appts.some((a) => t(a.booked_at) > c0 && t(a.booked_at) - c0 <= window)) recovered++;
      recoveryDials += outbound.filter((c) => t(c.started_at) > c0 && t(c.started_at) - c0 <= window).length;
    }

    // Closing
    const won = deals.find((d) => d.status === "won");
    if (won) {
      closes++;
      cash += Number(won.amount_collected) || 0;
      const closedAt = t(won.closed_at);
      const met = appts.filter((a) => a.status === "showed" && t(a.scheduled_for) <= closedAt).pop();
      if (met && !Number.isNaN(closedAt)) cycles.push((closedAt - t(met.scheduled_for)) / DAY);
    }
  }

  return {
    adSpend: input.adSpend,
    cash,
    cashPerClose: closes ? cash / closes : null,
    roas: input.adSpend ? cash / input.adSpend : null,
    funnel: { leads: leads.length, pickups, bookings, shows, closes },
    pickup: {
      outboundLeads: outboundLeads.length,
      called: outboundLeads.length - neverCalled,
      neverCalled,
      responseMinutes: quartiles(response),
      dial,
      uncontacted: leads.length - pickups,
    },
    meeting: {
      booking,
      gapDays: quartiles(gaps),
      outcome,
    },
    recovery: { cohort, recovered, dials: recoveryDials },
    closing: { avgCycleDays: cycles.length ? cycles.reduce((s, v) => s + v, 0) / cycles.length : null },
  };
}

export type Metrics = ReturnType<typeof computeMetrics>;
