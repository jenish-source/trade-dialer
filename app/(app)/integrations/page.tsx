import { supabaseServer } from "@/lib/supabase/server";
import { appUrl, envStatus } from "@/lib/env";
import { fDate, fTime } from "@/lib/format";
import { ConnectPagesButton, SyncSpendButton } from "@/components/SettingsForms";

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
          <h2><span className={`status-dot${ready("meta") ? " on" : ""}`} />Meta Ads</h2>
          <p className="sub">New lead form submissions arrive instantly, and daily ad spend per ad is pulled for the dashboard.</p>
          <div className="fl">Webhook callback URL (Meta app → Webhooks → Page → leadgen)</div>
          <Url path="/api/webhooks/meta" />
          <p className="sub">Verify token: the value of META_VERIFY_TOKEN.</p>
          <EnvList group="meta" />
          <p className="sub">Last Meta lead: {stamp(last("meta"))} · Last spend sync: {stamp(by.meta?.last_synced_at)}</p>
          {by.meta?.last_error && <p className="err">Last error: {by.meta.last_error}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <ConnectPagesButton disabled={!process.env.META_ACCESS_TOKEN} />
            <SyncSpendButton disabled={!ready("meta")} />
          </div>
          <p className="sub">Connect Facebook Page tells Meta to send new leads from every Page the access token manages. Press it once after setting up, and again if you add a Page.</p>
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
          <h2><span className={`status-dot${ready("webhook") ? " on" : ""}`} />Incoming webhook</h2>
          <p className="sub">Send leads from Zapier, Make, your website or anything else that can POST JSON.</p>
          <Url path="/api/webhooks/leads" />
          <p className="sub">Add the header <code>x-webhook-secret</code> with the value of INBOUND_WEBHOOK_SECRET.</p>
          <div className="code" style={{ whiteSpace: "pre-wrap" }}>{`{
  "name": "John Smith",
  "phone": "07700 900101",
  "email": "john@example.com",
  "postcode": "BS4 2DT",
  "campaign": "Website",
  "answers": { "What do you need?": "Roof repair" }
}`}</div>
          <EnvList group="webhook" />
          <p className="sub">Last webhook lead: {stamp(last("webhook"))}</p>
        </section>

        <section className="card">
          <h2><span className={`status-dot${ready("cron") ? " on" : ""}`} />Scheduled ad spend sync</h2>
          <p className="sub">Call this URL every hour from a scheduler (for example Netlify scheduled functions, Vercel cron or cron-job.org) with the header <code>Authorization: Bearer CRON_SECRET</code>.</p>
          <Url path="/api/cron/meta-spend" />
          <EnvList group="cron" />
        </section>
      </div>
    </>
  );
}
