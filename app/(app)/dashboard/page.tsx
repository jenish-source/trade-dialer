import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { byLeadIds, fetchAll } from "@/lib/chunk";
import { computeMetrics, type Quartiles, type StageChange } from "@/lib/metrics";
import { fDays, fMinutes, gbp, pct } from "@/lib/format";
import { DashboardFilters } from "@/components/DashboardFilters";
import type { Appointment, Call, Deal, Lead } from "@/lib/types";

type SP = Promise<Record<string, string | undefined>>;
const DAY = 86_400_000;

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return <div><div className="lbl">{label}</div><div className="big">{value}</div>{sub != null && <div className="sub">{sub}</div>}</div>;
}
function QBoxes({ q, f }: { q: Quartiles; f: (n: number) => string }) {
  if (!q) return <div className="sub">No data in this range</div>;
  const items: [string, number][] = [["Q1 · 25%", q.q1], ["Q2 · 50%", q.q2], ["Q3 · 75%", q.q3], ["Max · 100%", q.max], ["Average", q.avg]];
  return <div className="qs">{items.map(([l, v]) => <div key={l}><div className="lbl">{l}</div><div className="mid">{f(v)}</div></div>)}</div>;
}
function Effort({ a, b }: { a: number; b: number }) {
  if (!b) return <td>—</td>;
  return <td className={a / b >= 0.8 ? "good" : "bad"}>{pct(a, b)}</td>;
}

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const now = Date.now();
  const to = sp.to && !Number.isNaN(Date.parse(sp.to)) ? Date.parse(sp.to) : now;
  const from = sp.from && !Number.isNaN(Date.parse(sp.from)) ? Date.parse(sp.from) : now - 30 * DAY;
  const preset = sp.preset ?? (sp.from ? "custom" : "30");
  const { campaign = "", adset = "", ad = "" } = sp;
  const direct = campaign === "__direct";

  const sb = await supabaseServer();
  const settings = await getSettings(sb);

  const leads = await fetchAll<{ id: string; created_at: string; source: Lead["source"] }>((a, b) => {
    let lq = sb.from("leads").select("id,created_at,source").gte("created_at", new Date(from).toISOString()).lte("created_at", new Date(to).toISOString()).order("created_at").range(a, b);
    if (direct) lq = lq.eq("source", "inbound_call");
    else {
      if (campaign) lq = lq.eq("campaign_name", campaign);
      if (adset) lq = lq.eq("adset_name", adset);
      if (ad) lq = lq.eq("ad_name", ad);
    }
    return lq;
  });
  const ids = leads.map((l) => l.id);

  const [calls, appointments, deals, stageChanges, spendRows, optSpend, optLeads] = await Promise.all([
    byLeadIds<Call>(sb, "calls", "lead_id,direction,answered,duration_sec,started_at", ids),
    byLeadIds<Appointment>(sb, "appointments", "lead_id,booked_at,scheduled_for,status,cancelled_at", ids),
    byLeadIds<Deal>(sb, "deals", "lead_id,status,amount_collected,closed_at", ids),
    byLeadIds<StageChange>(sb, "activities", "lead_id,to_stage,occurred_at", ids, (q) => q.eq("type", "status_change")),
    (async () => {
      if (direct) return [];
      return fetchAll<{ date: string; spend: number }>((a, b) => {
        let q = sb.from("ad_spend").select("date,spend")
          .gte("date", new Date(from - DAY).toISOString().slice(0, 10)).lte("date", new Date(to).toISOString().slice(0, 10)).order("date").range(a, b);
        if (campaign) q = q.eq("campaign_name", campaign);
        if (adset) q = q.eq("adset_name", adset);
        if (ad) q = q.eq("ad_name", ad);
        return q;
      });
    })(),
    sb.from("ad_spend").select("campaign_name,adset_name,ad_name").gte("date", new Date(now - 400 * DAY).toISOString().slice(0, 10)).limit(20000),
    sb.from("leads").select("campaign_name,adset_name,ad_name").not("campaign_name", "is", null).limit(20000),
  ]);

  // Count only the part of each day's spend that falls inside the chosen window
  const adSpend = spendRows.reduce((s, r) => {
    const start = Date.parse(r.date + "T00:00:00Z");
    const overlap = Math.max(0, Math.min(to, start + DAY) - Math.max(from, start)) / DAY;
    return s + Number(r.spend) * overlap;
  }, 0);

  const optionMap = new Map<string, { campaign: string; adset: string; ad: string }>();
  for (const r of [...(optSpend.data ?? []), ...(optLeads.data ?? [])]) {
    const o = { campaign: r.campaign_name ?? "", adset: r.adset_name ?? "", ad: r.ad_name ?? "" };
    optionMap.set(`${o.campaign}|${o.adset}|${o.ad}`, o);
  }

  const m = computeMetrics({
    leads, calls, appointments, deals, stageChanges, adSpend, now,
    pickupMinSeconds: settings.pickup_min_seconds, recoveryWindowDays: settings.recovery_window_days,
  });
  const { leads: N, pickups: P, bookings: B, shows: S, closes: X } = m.funnel;
  const o = m.meeting.outcome;

  return (
    <>
      <div className="pageh"><h1>Dashboard</h1></div>
      <Suspense>
        <DashboardFilters from={new Date(from).toISOString()} to={new Date(to).toISOString()} preset={preset} options={[...optionMap.values()]} />
      </Suspense>

      <section className="card"><h2>Performance overview</h2>
        <div className="kpis">
          <Stat label="Ad spend" value={gbp(m.adSpend)} />
          <Stat label="Cash collected" value={gbp(m.cash)} />
          <Stat label="Cash per close" value={gbp(m.cashPerClose)} />
          <Stat label="ROAS" value={m.roas == null ? "—" : `${m.roas.toFixed(1)}x`} />
        </div>
        <div className="hr" />
        <div className="row r5" style={{ "--n": 5 } as React.CSSProperties}>
          <Stat label="Leads" value={N} sub="—" />
          <Stat label="Pickups" value={P} sub={pct(P, N)} />
          <Stat label="Bookings" value={B} sub={pct(B, P)} />
          <Stat label="Shows" value={S} sub={pct(S, B)} />
          <Stat label="Closes" value={X} sub={pct(X, S)} />
        </div>
      </section>

      <section className="card"><h2>Pickup performance</h2>
        <h3 style={{ marginTop: 0 }}>Response speed</h3>
        <QBoxes q={m.pickup.responseMinutes} f={fMinutes} />
        <p className="sub" style={{ margin: "8px 0 0" }}>
          {m.pickup.outboundLeads} leads · {m.pickup.called} called · {m.pickup.neverCalled} never called. Inbound callers are picked up when they ring, so they&apos;re left out of this and the table below. A pickup is an answered call of {settings.pickup_min_seconds}s or more.
        </p>
        <div className="hr" /><h3>Dial attempt performance</h3>
        <div className="scroll"><table><thead><tr><th>Attempt</th><th>Eligible leads</th><th>Called</th><th>Effort %</th><th>Pickup %</th><th>Pickups</th></tr></thead><tbody>
          {m.pickup.dial.map((r) => (
            <tr key={r.attempt}><td>{r.attempt}</td><td>{r.eligible}</td><td>{r.called}</td><Effort a={r.called} b={r.eligible} /><td>{pct(r.pickups, r.called)}</td><td>{r.pickups}</td></tr>
          ))}
        </tbody></table></div>
        <div className="hr" /><h3>Overall performance</h3>
        <div className="row r4" style={{ "--n": 4 } as React.CSSProperties}>
          <Stat label="Total leads" value={N} /><Stat label="Uncontacted leads" value={m.pickup.uncontacted} />
          <Stat label="Pickups" value={P} /><Stat label="Pickup rate" value={pct(P, N)} />
        </div>
      </section>

      <section className="card"><h2>Meeting performance</h2>
        <div className="row r3" style={{ "--n": 3 } as React.CSSProperties}>
          <Stat label="Booking rate" value={pct(B, P)} sub={`${B} of ${P} pickups`} />
          <Stat label="Show-up rate" value={pct(S, B)} sub={`${S} of ${B} bookings`} />
          <Stat label="Meeting rate" value={pct(S, P)} sub={`${S} of ${P} pickups`} />
        </div>
        <div className="hr" /><h3>Booking follow-up performance</h3>
        <div className="scroll"><table><thead><tr><th>Attempt</th><th>Eligible</th><th>Called</th><th>Effort %</th><th>Booking %</th><th>Booked</th></tr></thead><tbody>
          {m.meeting.booking.map((r) => (
            <tr key={r.step}><td>{r.step ? `Follow-up ${r.step}` : "First contact"}</td><td>{r.eligible}</td><td>{r.called}</td><Effort a={r.called} b={r.eligible} /><td>{pct(r.booked, r.called)}</td><td>{r.booked}</td></tr>
          ))}
        </tbody></table></div>
        <p className="sub" style={{ margin: "8px 0 0" }}>Leads moved to Lost or Unqualified drop out of the next follow-up.</p>
        <div className="hr" /><h3>Booked date – meeting date gap</h3>
        <QBoxes q={m.meeting.gapDays} f={fDays} />
        <div className="hr" /><h3>Appointment outcomes</h3>
        <div className="row r6" style={{ "--n": 6 } as React.CSSProperties}>
          <Stat label="Booked" value={B} /><Stat label="Showed" value={o.showed} />
          <Stat label="Show-up rate" value={pct(S, B)} /><Stat label="Cancelled" value={o.cancelled} />
          <Stat label="No-show" value={o.no_show} /><Stat label="Cancellation rate" value={pct(o.cancelled, B)} />
        </div>
        <p className="sub" style={{ margin: "8px 0 0" }}>{o.scheduled} still upcoming. Outcomes use each lead&apos;s latest appointment.</p>
      </section>

      <div className="two">
        <section className="card">
          <h2 style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>Cancellation recovery <span className="sub" style={{ fontWeight: 400 }}>{settings.recovery_window_days}-day mature cohort</span></h2>
          <div className="row r3" style={{ "--n": 3 } as React.CSSProperties}>
            <Stat label="Cancelled leads" value={m.recovery.cohort} /><Stat label="Recovered leads" value={m.recovery.recovered} />
            <Stat label="Recovery rate" value={pct(m.recovery.recovered, m.recovery.cohort)} />
          </div>
          <div className="hr" />
          <div className="row r3" style={{ "--n": 2 } as React.CSSProperties}>
            <Stat label="Total dials" value={m.recovery.dials} />
            <Stat label="Avg. dials per cancelled lead" value={m.recovery.cohort ? (m.recovery.dials / m.recovery.cohort).toFixed(1) : "—"} />
          </div>
          <p className="sub" style={{ margin: "12px 0 0" }}>Only cancellations at least {settings.recovery_window_days} days old, so every lead has had the full window to rebook.</p>
        </section>
        <section className="card"><h2>Closing performance</h2>
          <div className="row r3" style={{ "--n": 3 } as React.CSSProperties}>
            <Stat label="Total shows" value={S} /><Stat label="Total closed" value={X} /><Stat label="Closing rate" value={pct(X, S)} />
          </div>
          <div className="hr" />
          <Stat label="Average sales cycle" value={m.closing.avgCycleDays == null ? "—" : `${Math.round(m.closing.avgCycleDays * 10) / 10} days`} sub="Attended meeting → closed deal" />
          <div className="hr" />
          <div className="row r3" style={{ "--n": 2 } as React.CSSProperties}>
            <Stat label="Cash collected" value={gbp(m.cash)} /><Stat label="Cash collected per close" value={gbp(m.cashPerClose)} />
          </div>
        </section>
      </div>
    </>
  );
}
