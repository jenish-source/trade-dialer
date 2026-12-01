import { supabaseServer } from "@/lib/supabase/server";
import { appUrl, envStatus } from "@/lib/env";
import { fDate, fTime } from "@/lib/format";
import { AdSpendForm, DeleteSpendButton } from "@/components/SettingsForms";
import { gbp } from "@/lib/format";

function EnvList({ group }: { group: Parameters<typeof envStatus>[0] }) {
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: "8px 0", display: "grid", gap: 4 }}>
      {envStatus(group).map((e) => <li key={e.name} className="sub"><span className={`status-dot${e.set ? " on" : ""}`} />{e.name} {e.set ? "set" : "missing"}</li>)}
    </ul>
  );
}
const ready = (g: Parameters<typeof envStatus>[0]) => envStatus(g).every((e) => e.set);
const Url = ({ path }: { path: string }) => <div className="code">{appUrl()}{path}</div>;

export default async function Integrations() {
  const sb = await supabaseServer();
  const [{ data: rows }, { data: recent }, { data: spend }, { data: camps }] = await Promise.all([
    sb.from("integrations").select("*"),
    sb.from("leads").select("source,created_at").order("created_at", { ascending: false }).limit(500),
    sb.from("ad_spend").select("date,ad_id,campaign_name,adset_name,ad_name,spend").like("ad_id", "manual|%").order("date", { ascending: false }).limit(5000),
    sb.from("leads").select("campaign_name").not("campaign_name", "is", null).limit(5000),
  ]);
  // Group manual spend rows back into the entries that were typed in
  const entries = new Map<string, { key: string; label: string; from: string; to: string; total: number }>();
  for (const r of spend ?? []) {
    const e = entries.get(r.ad_id) ?? { key: r.ad_id, label: [r.campaign_name, r.adset_name, r.ad_name].filter(Boolean).join(" · "), from: r.date, to: r.date, total: 0 };
    if (r.date < e.from) e.from = r.date;
    if (r.date > e.to) e.to = r.date;
    e.total += Number(r.spend);
    entries.set(r.ad_id, e);
  }
  const campaigns = [...new Set((camps ?? []).map((c) => c.campaign_name as string))].sort();
  const by = Object.fromEntries((rows ?? []).map((r) => [r.provider, r]));
  const last = (src: string) => recent?.find((l) => l.source === src)?.created_at;
  const stamp = (s?: string | null) => (s ? `${fDate(s)} ${fTime(s)}` : "never");

  return (
    <>
      <div className="pageh"><h1>Integrations</h1></div>
      <p className="muted" style={{ marginTop: -4 }}>Keys and tokens live in your hosting environment variables, never in the database. This page only shows whether each one is set.</p>
      <div className="grid2">
        <section className="card">
          <h2>Ad spend</h2>
          <p className="sub">Type in what you spent on ads. The dashboard uses it for ad spend, ROAS and cost per lead. For a week or a month, pick the start and end dates and the total is spread evenly across those days. Use the same campaign, ad set and ad names as your leads so the dashboard filters match.</p>
          <AdSpendForm campaigns={campaigns} />
          {entries.size > 0 && (
            <div style={{ display: "grid", gap: 6, marginTop: 12 }}>
              {[...entries.values()].sort((a, b) => b.to.localeCompare(a.to)).map((e) => (
                <div key={e.key} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }} className="sub">
                  <span><b>{gbp(e.total)}</b> · {e.label} · {fDate(e.from)}{e.to !== e.from ? ` to ${fDate(e.to)}` : ""}</span>
                  <DeleteSpendButton adKey={e.key} from={e.from} to={e.to} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h2><span className={`status-dot${ready("twilio") ? " on" : ""}`} />Twilio</h2>
          <p className="sub">Calls from the browser, inbound calls to your number, SMS and call recordings.</p>
          <div className="fl">Phone number → A call comes in (webhook, POST), and TwiML app Voice URL</div>
          <Url path="/api/twilio/voice" />
          <div className="fl" style={{ marginTop: 10 }}>Phone number → A message comes in (webhook, POST)</div>
          <Url path="/api/twilio/sms" />
          <EnvList group="twilio" />
          <p className="sub">Last inbound caller: {stamp(last("inbound_call"))}</p>
        </section>

        <section className="card">
          <h2><span className={`status-dot${ready("webhook") ? " on" : ""}`} />Lead webhook (Meta lead ads via Make)</h2>
          <p className="sub">Make or Zapier watch your Facebook lead forms and send each new lead here. Your website or any other tool that can POST JSON can use it too. Add <code>"source": "meta"</code> for Facebook leads.</p>
          <Url path="/api/webhooks/leads" />
          <p className="sub">Add the header <code>x-webhook-secret</code> with the value of INBOUND_WEBHOOK_SECRET.</p>
          <div className="code" style={{ whiteSpace: "pre-wrap" }}>{`{
  "name": "John Smith",
  "phone": "07700 900101",
  "email": "john@example.com",
  "postcode": "BS4 2DT",
  "source": "meta",
  "lead_id": "1234567890",
  "campaign": "Roofing",
  "adset": "Bristol",
  "ad": "Ad 1",
  "answers": { "What do you need?": "Roof repair" }
}`}</div>
          <EnvList group="webhook" />
          <p className="sub">Last Meta lead: {stamp(last("meta"))} · Last other webhook lead: {stamp(last("webhook"))}</p>
        </section>

      </div>
    </>
  );
}
