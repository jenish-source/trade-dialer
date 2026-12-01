import { supabaseServer } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { byLeadIds, fetchAll } from "@/lib/chunk";
import { Board, type Card } from "@/components/Board";
import type { Lead } from "@/lib/types";
import { SOURCE_LABEL } from "@/lib/format";

export default async function PipelinePage() {
  const sb = await supabaseServer();
  const settings = await getSettings(sb);
  // Closed-out leads older than 90 days drop off the board to keep it fast
  const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const leads = await fetchAll<Lead>((a, b) =>
    sb.from("leads").select("*").or(`stage.in.(new,follow_up,booked,showed),last_activity_at.gte.${cutoff}`).order("last_activity_at", { ascending: false }).range(a, b), 5000);
  const ids = leads.map((l) => l.id);
  const [calls, acts, appts, deals] = await Promise.all([
    byLeadIds<{ lead_id: string }>(sb, "calls", "lead_id", ids),
    byLeadIds<{ lead_id: string; type: string }>(sb, "activities", "lead_id,type", ids, (q) => q.in("type", ["sms_in", "sms_out", "note"])),
    byLeadIds<{ lead_id: string; scheduled_for: string; status: string }>(sb, "appointments", "lead_id,scheduled_for,status", ids, (q) => q.eq("status", "scheduled")),
    byLeadIds<{ lead_id: string; amount_collected: number; status: string }>(sb, "deals", "lead_id,amount_collected,status", ids),
  ]);
  const count = <T extends { lead_id: string }>(rows: T[], pred: (r: T) => boolean = () => true) => {
    const m = new Map<string, number>();
    rows.forEach((r) => pred(r) && m.set(r.lead_id, (m.get(r.lead_id) ?? 0) + 1));
    return m;
  };
  const nCalls = count(calls), nSms = count(acts, (a) => a.type !== "note"), nNotes = count(acts, (a) => a.type === "note");
  const upcoming = new Map(appts.filter((a) => Date.parse(a.scheduled_for) > Date.now()).map((a) => [a.lead_id, a.scheduled_for]));
  const won = new Map(deals.filter((d) => d.status === "won").map((d) => [d.lead_id, Number(d.amount_collected)]));

  const cards: Card[] = leads.map((l) => ({
    id: l.id,
    name: `${l.first_name} ${l.last_name}`.trim() || "Unnamed lead",
    phone: l.phone,
    stage: l.stage,
    value: won.get(l.id) ?? (l.job_value != null ? Number(l.job_value) : null),
    service: l.form_answers?.find((a) => /service|need/i.test(a.question))?.answer ?? l.form_answers?.[0]?.answer ?? null,
    source: l.source === "meta" ? [l.campaign_name, l.ad_name].filter(Boolean).join(" · ") || "Meta Ads" : l.source === "inbound_call" ? "Inbound call" : l.campaign_name ?? SOURCE_LABEL[l.source] ?? l.source,
    calls: nCalls.get(l.id) ?? 0,
    sms: nSms.get(l.id) ?? 0,
    notes: nNotes.get(l.id) ?? 0,
    upcoming: upcoming.get(l.id) ?? null,
    lastActivity: l.last_activity_at,
    created: l.created_at,
  }));

  return <Board cards={cards} pipeline={settings.pipeline} />;
}
