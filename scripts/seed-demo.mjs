// Fills a database with realistic sample leads so you can try Trade Dialer before connecting Meta and Twilio.
// Usage: NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-demo.mjs [--email you@example.com --password ...]
// Only run this against a test project: it adds about 120 fake leads.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY"); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };

let seed = 20261201;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const pick = (a) => a[Math.floor(R() * a.length)];
const M = 60e3, H = 36e5, D = 864e5, NOW = Date.now();
const iso = (t) => new Date(t).toISOString();
const biz = (t) => { const d = new Date(t); const h = d.getUTCHours(); if (h >= 8 && h < 20) return t; if (h >= 20) d.setUTCDate(d.getUTCDate() + 1); d.setUTCHours(8, ri(30, 59), 0, 0); return d.getTime(); };

const CAMPAIGNS = [
  { name: "Roofing", sets: [{ name: "Bristol", ads: ["Ad 1", "Ad 2", "Ad 4"], pc: ["BS4 2DT", "BS3 1QA", "BS7 8NE", "BS5 6XY"] }, { name: "Bath", ads: ["Ad 3", "Ad 5"], pc: ["BA1 3EP", "BA2 4QR"] }],
    q: [["What's wrong with your roof?", ["Roof leaking", "Missing tiles", "Moss build-up", "Flat roof cracking"]], ["What service do you need?", ["Roof repair", "Full re-roof", "Roof inspection"]]] },
  { name: "Guttering", sets: [{ name: "Bristol", ads: ["Gutter 1", "Gutter 2"], pc: ["BS6 5LP", "BS8 4RT"] }, { name: "Cardiff", ads: ["Gutter 3"], pc: ["CF5 1AB", "CF14 3QZ"] }],
    q: [["What's the issue?", ["Overflowing gutters", "Leaking joints", "Broken downpipe"]], ["What service do you need?", ["Gutter clean", "Gutter repair", "Gutter replacement"]]] },
];
const ADS = CAMPAIGNS.flatMap((c, ci) => c.sets.flatMap((s) => s.ads.map((a, ai) => ({ c: c.name, s: s.name, a, ci, set: s, id: `${c.name}-${s.name}-${a}`.replace(/\W+/g, "-").toLowerCase() }))));
const FIRST = ["John", "Sarah", "David", "Emma", "James", "Claire", "Mark", "Rachel", "Paul", "Laura", "Steve", "Helen", "Gary", "Nicola", "Chris", "Amy", "Dan", "Kelly", "Tom", "Lisa"];
const LAST = ["Smith", "Jones", "Taylor", "Brown", "Williams", "Wilson", "Evans", "Thomas", "Roberts", "Walker", "Wright", "Hughes", "Green", "Hall", "Wood"];

async function main() {
  const email = arg("email"), password = arg("password");
  if (email && password) {
    const { error } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Demo admin" } });
    if (error && !/already/i.test(error.message)) throw error;
    console.log(`User ready: ${email}`);
  }
  const leads = [], calls = [], acts = [], appts = [], deals = [];
  for (let i = 0; i < 120; i++) {
    const inbound = R() < 0.13;
    const ad = inbound ? null : pick(ADS);
    const camp = ad ? CAMPAIGNS[ad.ci] : CAMPAIGNS[0];
    const created = Math.min(NOW - 30 * M, (() => { const d = new Date(NOW - Math.pow(R(), 1.15) * 92 * D); d.setUTCHours(ri(7, 20), ri(0, 59)); return d.getTime(); })());
    const id = crypto.randomUUID();
    let stage = "new";
    const stageTo = (at, to) => { if (stage !== to) { acts.push({ lead_id: id, type: "status_change", from_stage: stage, to_stage: to, occurred_at: iso(at) }); stage = to; } };
    const call = (o) => calls.push({ lead_id: id, status: o.answered ? "completed" : "no-answer", ...o, started_at: iso(o.at), at: undefined });
    acts.push({ lead_id: id, type: "created", body: inbound ? "Called the Twilio number" : `Meta Ads · ${ad.a}`, occurred_at: iso(created) });
    let pickup = null, t;
    if (inbound) { call({ at: created, direction: "inbound", purpose: "other", attempt: 0, answered: true, duration_sec: ri(120, 400) }); pickup = created; stageTo(created + M, "follow_up"); }
    else if (R() > 0.07) {
      t = biz(created + (R() < 0.6 ? ri(1, 10) : R() < 0.65 ? ri(10, 40) : ri(40, 240)) * M);
      for (let k = 1; k <= 5 && t < NOW; k++) {
        const ans = R() < [0.44, 0.45, 0.5, 0.55, 0.5][k - 1];
        call({ at: t, direction: "outbound", purpose: "dial", attempt: k, answered: ans, duration_sec: ans ? ri(95, 420) : ri(5, 15) });
        if (k === 1) stageTo(t, "follow_up");
        if (ans) { pickup = t; break; }
        if (k === 5 || R() > [0.88, 0.6, 0.45, 0.4][k - 1]) break;
        t = biz(t + (k === 1 ? ri(2, 6) : ri(18, 30)) * H);
      }
    }
    if (pickup) {
      t = pickup;
      let booked = null;
      for (let st = 0; st < 4; st++) {
        if (st > 0) { if (R() > [1, 0.8, 0.7, 0.5][st]) break; t = biz(t + ri(20, 48) * H); if (t > NOW) break; }
        const r = R(), book = r < [0.45, 0.5, 0.5, 0.4][st], lose = !book && r < [0.57, 0.6, 0.6, 0.6][st];
        if (st > 0) call({ at: t, direction: "outbound", purpose: "booking", attempt: st, answered: book || lose || R() < 0.4, duration_sec: book || lose ? ri(80, 300) : ri(5, 15) });
        if (book) { booked = t + 3 * M; break; }
        if (lose) { stageTo(t + M, R() < 0.5 ? "lost" : "unqualified"); break; }
      }
      if (booked) {
        const meet = (() => { const d = new Date(booked + pick([1, 1, 2, 2, 3, 4, 5, 7]) * D); d.setUTCHours(ri(9, 16), 0, 0, 0); return d.getTime(); })();
        const a = { id: crypto.randomUUID(), lead_id: id, booked_at: iso(booked), scheduled_for: iso(meet), status: "scheduled" };
        appts.push(a); stageTo(booked, "booked");
        acts.push({ lead_id: id, type: "sms_out", body: `Hi, just confirming your visit on ${new Date(meet).toLocaleDateString("en-GB", { weekday: "long" })}.`, occurred_at: iso(booked + 2 * M) });
        if (meet < NOW) {
          const r = R();
          if (r < 0.15) {
            a.status = "cancelled"; a.cancelled_at = iso(meet - ri(4, 26) * H); stageTo(meet - 4 * H, "follow_up");
            let ct = Date.parse(a.cancelled_at); const rec = R() < 0.42, n = ri(1, 4);
            for (let k = 1; k <= n; k++) {
              ct = biz(ct + ri(20, 70) * H); if (ct > NOW) break;
              const last = k === n && rec;
              call({ at: ct, direction: "outbound", purpose: "recovery", attempt: k, answered: last, duration_sec: last ? ri(90, 240) : 10 });
              if (last) { appts.push({ lead_id: id, booked_at: iso(ct + 3 * M), scheduled_for: iso(ct + 3 * D), status: ct + 3 * D < NOW ? "showed" : "scheduled", is_recovery: true, recovered_from: a.id }); stageTo(ct + 3 * M, "booked"); }
            }
          } else if (r < 0.26) { a.status = "no_show"; stageTo(meet + H, "follow_up"); }
          else {
            a.status = "showed"; stageTo(meet + H, "showed");
            if (R() < 0.47) {
              const at = meet + ri(0, 12) * D + 2 * H;
              if (at < NOW) { const amt = 250 * ri(10, 38); deals.push({ lead_id: id, status: "won", quoted_value: amt, amount_collected: amt, closed_at: iso(at) }); stageTo(at, "won"); }
            }
          }
        }
      }
    }
    leads.push({
      id, first_name: pick(FIRST), last_name: pick(LAST), phone: `+447700900${String(100 + i).padStart(3, "0")}`,
      email: null, postcode: ad ? pick(ad.set.pc) : "BS4 1PL", source: inbound ? "inbound_call" : "meta",
      campaign_id: ad ? ad.c.toLowerCase() : null, campaign_name: ad?.c ?? null, adset_id: ad ? `${ad.c}-${ad.s}`.toLowerCase() : null, adset_name: ad?.s ?? null,
      ad_id: ad?.id ?? null, ad_name: ad?.a ?? null,
      form_answers: inbound ? [] : camp.q.map(([q, o]) => ({ question: q, answer: pick(o) })),
      stage, job_value: 250 * ri(8, 30), created_at: iso(created),
    });
  }
  const spend = [];
  for (let d = 0; d < 93; d++) for (const a of ADS) spend.push({ date: iso(NOW - d * D).slice(0, 10), campaign_id: a.c.toLowerCase(), campaign_name: a.c, adset_id: `${a.c}-${a.s}`.toLowerCase(), adset_name: a.s, ad_id: a.id, ad_name: a.a, spend: Math.round(ri(300, 800)) / 100 });

  const ins = async (table, rows) => { for (let i = 0; i < rows.length; i += 500) { const { error } = await sb.from(table).insert(rows.slice(i, i + 500)); if (error) throw new Error(`${table}: ${error.message}`); } };
  await ins("leads", leads);
  await ins("calls", calls.map(({ at, ...c }) => c));
  await ins("activities", acts);
  await ins("appointments", appts.filter((a) => !a.recovered_from));
  await ins("appointments", appts.filter((a) => a.recovered_from));
  await ins("deals", deals);
  const { error } = await sb.from("ad_spend").upsert(spend, { onConflict: "date,ad_id" });
  if (error) throw error;
  console.log(`Seeded ${leads.length} leads, ${calls.length} calls, ${appts.length} appointments, ${deals.length} won deals, ${spend.length} spend rows.`);
}
main().catch((e) => { console.error(e); process.exit(1); });
