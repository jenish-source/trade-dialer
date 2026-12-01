import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { Icon } from "@/components/Icon";
import { fDate, fTime, fullName, gbp, initials, mmss, SOURCE_LABEL } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import { AppointmentsPanel, CallButton, Conversation, DealPanel, DetailsEditor, FollowUps, NoteForm, SmsButton, StageSelect } from "@/components/LeadProfile";
import type { Activity, Appointment, Call, Deal, Lead } from "@/lib/types";

export default async function LeadProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: lead } = await sb.from("leads").select("*").eq("id", id).maybeSingle<Lead>();
  if (!lead) notFound();

  const [settings, calls, acts, appts, deal, newer, total, prev, next] = await Promise.all([
    getSettings(sb),
    sb.from("calls").select("*").eq("lead_id", id).order("started_at").then((r) => (r.data ?? []) as Call[]),
    sb.from("activities").select("*").eq("lead_id", id).order("occurred_at").then((r) => (r.data ?? []) as Activity[]),
    sb.from("appointments").select("*").eq("lead_id", id).order("booked_at").then((r) => (r.data ?? []) as Appointment[]),
    sb.from("deals").select("*").eq("lead_id", id).maybeSingle<Deal>().then((r) => r.data),
    sb.from("leads").select("id", { count: "exact", head: true }).gt("created_at", lead.created_at).then((r) => r.count ?? 0),
    sb.from("leads").select("id", { count: "exact", head: true }).then((r) => r.count ?? 0),
    sb.from("leads").select("id").gt("created_at", lead.created_at).order("created_at", { ascending: true }).limit(1).then((r) => r.data?.[0]?.id as string | undefined),
    sb.from("leads").select("id").lt("created_at", lead.created_at).order("created_at", { ascending: false }).limit(1).then((r) => r.data?.[0]?.id as string | undefined),
  ]);
  const label = (k: string | null) => settings.pipeline.find((p) => p.key === k)?.label ?? k ?? "";
  const name = fullName(lead);

  // Activity timeline: every logged event, newest first
  type Item = { at: string; icon: string; title: string; desc: string };
  const items: Item[] = [
    ...calls.map((c) => ({
      at: c.started_at,
      icon: c.answered ? "phone" : "miss",
      title: c.direction === "inbound" ? (c.answered ? "Inbound call answered" : "Missed inbound call") : c.answered ? "Call answered" : "Call attempted",
      desc: c.answered ? `Duration: ${mmss(c.duration_sec)}` : c.status === "ringing" ? "In progress" : "No answer",
    })),
    ...acts.filter((a) => a.type !== "follow_up" || a.completed_at).map((a) => ({
      at: a.occurred_at,
      icon: { created: "user", status_change: "swap", note: "note", sms_out: "sms", sms_in: "sms", follow_up: "check", appointment: "cal", deal: "pound" }[a.type],
      title: { created: "Lead created", status_change: "Status updated", note: "Note added", sms_out: "SMS sent", sms_in: "SMS received", follow_up: "Follow-up done", appointment: a.body ?? "Appointment", deal: a.body ?? "Deal" }[a.type],
      desc: a.type === "created" ? (lead.source === "meta" ? `Meta Ads${lead.ad_name ? ` · ${lead.ad_name}` : ""}` : a.body ?? SOURCE_LABEL[lead.source])
        : a.type === "status_change" ? `${label(a.from_stage)} → ${label(a.to_stage)}`
        : a.type === "appointment" && typeof a.meta?.scheduled_for === "string" ? `${fDate(a.meta.scheduled_for)} · ${fTime(a.meta.scheduled_for)}`
        : a.type === "deal" && a.meta?.collected ? gbp(Number(a.meta.collected))
        : a.type === "follow_up" ? a.body ?? "" : "",
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <>
      <div className="ph">
        <Link className="ib" href="/leads" aria-label="Back to leads"><Icon name="back" /></Link>
        <h1>Lead profile</h1>
        <div className="nav">
          <span>{newer + 1} / {total}</span>
          {prev ? <Link className="ib" href={`/leads/${prev}`} aria-label="Previous lead"><Icon name="left" /></Link> : <span className="ib" style={{ opacity: .4 }}><Icon name="left" /></span>}
          {next ? <Link className="ib" href={`/leads/${next}`} aria-label="Next lead"><Icon name="right" /></Link> : <span className="ib" style={{ opacity: .4 }}><Icon name="right" /></span>}
        </div>
      </div>
      <div className="prof">
        <section className="card">
          <h2><Icon name="user" size={20} /> Lead details</h2>
          <div className="who"><div className="av">{initials(lead)}</div><b>{name}</b></div>
          <StageSelect leadId={lead.id} stage={lead.stage} pipeline={settings.pipeline} />
          <div className="kv">
            <Icon name="phone" /><span>{displayPhone(lead.phone) || <span className="muted">No phone</span>}</span>
            <span style={{ display: "flex", gap: 6 }}>{lead.phone && <><CallButton leadId={lead.id} name={name} phone={lead.phone} /><SmsButton /></>}</span>
            <Icon name="mail" /><span style={{ overflowWrap: "anywhere" }}>{lead.email}</span><span />
            <Icon name="pin" /><span>{lead.postcode}</span><span />
            <Icon name="cal" /><span>Created {fDate(lead.created_at)} · {fTime(lead.created_at)}</span><span />
            <Icon name="pound" /><span>Job value {gbp(lead.job_value)}</span><span />
          </div>
          <DetailsEditor lead={lead} />
          <div className="hr" /><h2 style={{ fontSize: 16 }}><Icon name="note" /> Form answers</h2>
          {lead.form_answers?.length
            ? lead.form_answers.map((a, i) => <div key={i}><div className="sub">{a.question}</div><div className="ans">{a.answer}</div></div>)
            : <p className="sub">{lead.source === "inbound_call" ? "No form. This lead called your Twilio number." : "No form answers."}</p>}
          <div className="hr" /><h2 style={{ fontSize: 16 }}><Icon name="layers" /> Lead attribution</h2>
          <div className="attr">
            <span>Source</span><span>{SOURCE_LABEL[lead.source]}</span>
            <span>Campaign</span><span>{lead.campaign_name ?? "—"}</span>
            <span>Ad set</span><span>{lead.adset_name ?? "—"}</span>
            <span>Ad</span><span>{lead.ad_name ?? "—"}</span>
          </div>
          <div className="hr" /><h2 style={{ fontSize: 16 }}><Icon name="note" /> Notes</h2>
          <div className="notes">
            {acts.filter((a) => a.type === "note").map((n) => <div key={n.id} className="note">{n.body}</div>)}
            <NoteForm leadId={lead.id} />
          </div>
        </section>

        <Conversation leadId={lead.id} name={name} phone={lead.phone} calls={calls} activities={acts} />

        <div className="act" style={{ display: "grid", gap: 14 }}>
          <section className="card"><h2><Icon name="cal" size={20} /> Appointments</h2><AppointmentsPanel leadId={lead.id} appointments={appts} /></section>
          <section className="card"><h2><Icon name="pound" size={20} /> Job &amp; deal</h2><DealPanel leadId={lead.id} deal={deal} jobValue={lead.job_value} /></section>
          <section className="card"><h2><Icon name="clock" size={20} /> Follow-ups</h2><FollowUps leadId={lead.id} items={acts.filter((a) => a.type === "follow_up")} /></section>
          <section className="card"><h2><Icon name="clock" size={20} /> Activity history</h2>
            <div className="tl">
              {items.map((e, i) => (
                <div className="ti" key={i}>
                  <div><div className="tt">{e.title}</div><div className="sub">{e.desc}</div></div>
                  <div className="sub" style={{ whiteSpace: "nowrap", textAlign: "right" }}>{fTime(e.at)}<br />{fDate(e.at)}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
