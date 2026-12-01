import { supabaseServer } from "@/lib/supabase/server";
import { appUrl, envStatus } from "@/lib/env";
import { fDate, fTime } from "@/lib/format";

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
  const [{ data: rows }, { data: recent }] = await Promise.all([
    sb.from("integrations").select("*"),
    sb.from("leads").select("source,created_at").order("created_at", { ascending: false }).limit(500),
  ]);
  const by = Object.fromEntries((rows ?? []).map((r) => [r.provider, r]));
  const last = (src: string) => recent?.find((l) => l.source === src)?.created_at;
  const stamp = (s?: string | null) => (s ? `${fDate(s)} ${fTime(s)}` : "never");

  return (
    <>
      <div className="pageh"><h1>Integrations</h1></div>
      <p className="muted" style={{ marginTop: -4 }}>Keys and tokens live in your hosting environment variables, never in the database. This page only shows whether each one is set.</p>
      <div className="grid2">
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
