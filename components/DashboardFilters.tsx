"use client";
import { useRouter, useSearchParams } from "next/navigation";

type Opt = { campaign: string; adset: string; ad: string };
const PRESETS: [string, string][] = [["today", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last 12 months"], ["custom", "Custom"]];

const toLocal = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function DashboardFilters({ from, to, preset, options }: { from: string; to: string; preset: string; options: Opt[] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const campaign = sp.get("campaign") ?? "";
  const adset = sp.get("adset") ?? "";
  const ad = sp.get("ad") ?? "";

  const push = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    router.push(`/dashboard?${next.toString()}`);
  };
  const setPreset = (p: string) => {
    if (p === "custom") return push({ preset: "custom", from, to });
    const now = new Date();
    const start = p === "today" ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : new Date(now.getTime() - Number(p) * 86400000);
    push({ preset: p, from: start.toISOString(), to: null });
  };
  const setDate = (k: "from" | "to", v: string) => {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return;
    push({ preset: "custom", from: k === "from" ? d.toISOString() : from, to: k === "to" ? d.toISOString() : to });
  };

  const uniq = (a: string[]) => [...new Set(a.filter(Boolean))].sort();
  const campaigns = uniq(options.map((o) => o.campaign));
  const adsets = uniq(options.filter((o) => !campaign || o.campaign === campaign).map((o) => o.adset));
  const ads = uniq(options.filter((o) => (!campaign || o.campaign === campaign) && (!adset || o.adset === adset)).map((o) => o.ad));
  const direct = campaign === "__direct";

  return (
    <section className="card">
      <h2>Global filters</h2>
      <div className="dates">
        <div><label className="flab" htmlFor="f-range">Date range</label>
          <select id="f-range" value={preset} onChange={(e) => setPreset(e.target.value)}>
            {PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></div>
        <div><label className="flab" htmlFor="f-from">Start</label>
          <input type="datetime-local" id="f-from" defaultValue={toLocal(from)} key={`f${from}`} onChange={(e) => setDate("from", e.target.value)} /></div>
        <div><label className="flab" htmlFor="f-to">End</label>
          <input type="datetime-local" id="f-to" defaultValue={toLocal(to)} key={`t${to}`} onChange={(e) => setDate("to", e.target.value)} /></div>
      </div>
      <div className="filters">
        <div><label htmlFor="f-campaign">Campaign</label>
          <select id="f-campaign" value={campaign} onChange={(e) => push({ campaign: e.target.value, adset: null, ad: null })}>
            <option value="">All campaigns</option>
            {campaigns.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value="__direct">Direct call (no ad)</option>
          </select></div>
        <div><label htmlFor="f-adset">Ad set</label>
          <select id="f-adset" value={adset} disabled={direct} onChange={(e) => push({ adset: e.target.value, ad: null })}>
            <option value="">All ad sets</option>
            {adsets.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></div>
        <div><label htmlFor="f-ad">Ad</label>
          <select id="f-ad" value={ad} disabled={direct} onChange={(e) => push({ ad: e.target.value })}>
            <option value="">All ads</option>
            {ads.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></div>
      </div>
    </section>
  );
}
