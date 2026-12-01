"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { useDialer } from "./Dialer";
import { addFollowUp, addNote, bookAppointment, completeFollowUp, deleteLead, saveDeal, sendSms, setAppointmentStatus, setStage, updateLead } from "@/lib/actions";
import { fDate, fDayLong, fTime, gbp, mmss } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import type { Activity, Appointment, Call, Deal, Lead, Stage, StageConfig } from "@/lib/types";

export function StageSelect({ leadId, stage, pipeline }: { leadId: string; stage: Stage; pipeline: StageConfig[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <select aria-label="Pipeline stage" value={stage} disabled={pending}
      onChange={(e) => start(async () => { await setStage(leadId, e.target.value as Stage); router.refresh(); })}>
      {pipeline.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
    </select>
  );
}

export function CallButton({ leadId, name, phone, big }: { leadId: string; name: string; phone: string; big?: boolean }) {
  const d = useDialer();
  return (
    <button className="ib" aria-label={`Call ${name}`} title={d.ready ? "Call" : d.status} disabled={!d.ready || d.busy}
      style={!d.ready ? { opacity: 0.5 } : undefined} onClick={() => d.call({ leadId, name, phone: displayPhone(phone) })}>
      <Icon name="phone" size={big ? 20 : 18} />
    </button>
  );
}

export function SmsButton() {
  return (
    <button className="ib" aria-label="Send SMS" onClick={() => {
      const el = document.getElementById("sms-input") as HTMLInputElement | null;
      el?.scrollIntoView({ block: "center" });
      el?.focus();
    }}><Icon name="sms" /></button>
  );
}

export function DetailsEditor({ lead }: { lead: Lead }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(updateLead.bind(null, lead.id), null);
  useEffect(() => { if (state?.ok) setOpen(false); }, [state]);
  if (!open) return <button className="btn sm" onClick={() => setOpen(true)}>Edit details</button>;
  return (
    <form className="form" action={action} style={{ marginTop: 8 }}>
      <div className="two-col">
        <div><label htmlFor="e-first">First name</label><input id="e-first" name="first_name" type="text" defaultValue={lead.first_name} /></div>
        <div><label htmlFor="e-last">Last name</label><input id="e-last" name="last_name" type="text" defaultValue={lead.last_name} /></div>
      </div>
      <div><label htmlFor="e-phone">Phone</label><input id="e-phone" name="phone" type="tel" defaultValue={displayPhone(lead.phone)} /></div>
      <div><label htmlFor="e-email">Email</label><input id="e-email" name="email" type="email" defaultValue={lead.email ?? ""} /></div>
      <div className="two-col">
        <div><label htmlFor="e-pc">Postcode</label><input id="e-pc" name="postcode" type="text" defaultValue={lead.postcode ?? ""} /></div>
        <div><label htmlFor="e-val">Job value (£)</label><input id="e-val" name="job_value" type="number" min="0" step="50" defaultValue={lead.job_value ?? ""} /></div>
      </div>
      {state?.error && <p className="err">{state.error}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn w" disabled={pending}>Save</button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button type="button" className="btn danger" style={{ marginLeft: "auto" }}
          onClick={() => { if (window.confirm("Delete this lead and all of its history? This can't be undone.")) deleteLead(lead.id); }}>Delete lead</button>
      </div>
    </form>
  );
}

export function NoteForm({ leadId }: { leadId: string }) {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addNote(leadId, text); if (r.ok) setText(""); }); }}>
      <textarea aria-label="New note" placeholder="Add a note" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn" style={{ marginTop: 6 }} disabled={pending || !text.trim()}>Add note</button>
    </form>
  );
}

type ConvItem = { at: string; kind: "call"; call: Call } | { at: string; kind: "sms" | "note"; act: Activity };

export function Conversation({ leadId, name, phone, calls, activities }: { leadId: string; name: string; phone: string | null; calls: Call[]; activities: Activity[] }) {
  const [tab, setTab] = useState<"all" | "calls" | "sms" | "notes">("all");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const thread = useRef<HTMLDivElement>(null);
  const items: ConvItem[] = [
    ...calls.map((c) => ({ at: c.started_at, kind: "call" as const, call: c })),
    ...activities.filter((a) => a.type === "sms_in" || a.type === "sms_out").map((a) => ({ at: a.occurred_at, kind: "sms" as const, act: a })),
    ...activities.filter((a) => a.type === "note").map((a) => ({ at: a.occurred_at, kind: "note" as const, act: a })),
  ].filter((x) => tab === "all" || (tab === "calls" && x.kind === "call") || (tab === "sms" && x.kind === "sms") || (tab === "notes" && x.kind === "note"))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  useEffect(() => { if (thread.current) thread.current.scrollTop = thread.current.scrollHeight; }, [items.length, tab]);

  let lastDay = "";
  return (
    <section className="card">
      <h2 style={{ justifyContent: "space-between" }}><Icon name="sms" size={20} /><span style={{ flex: 1 }}>Conversations</span>
        {phone && <CallButton leadId={leadId} name={name} phone={phone} />}</h2>
      <div className="ctabs">
        {(["all", "calls", "sms", "notes"] as const).map((k) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{k === "sms" ? "SMS" : k[0].toUpperCase() + k.slice(1)}</button>
        ))}
      </div>
      <div className="thread" ref={thread}>
        {!items.length && <p className="sub">Nothing here yet.</p>}
        {items.map((x, i) => {
          const day = fDayLong(x.at);
          const sep = day !== lastDay ? <div className="day"><span>{day}</span></div> : null;
          lastDay = day;
          if (x.kind === "call") {
            const c = x.call;
            const title = `${c.direction === "inbound" ? "Inbound" : "Outbound"} call – ${c.status === "ringing" ? "In progress" : c.answered ? "Answered" : "No answer"}`;
            return (
              <div key={i}>{sep}
                <div className="ev">
                  <div className="evr"><Icon name={c.answered ? "phone" : "miss"} size={20} />
                    <div><div className="t">{title}</div><div className="sub">{fTime(c.started_at)} · Duration: {c.answered ? mmss(c.duration_sec) : `${c.duration_sec}s`}</div></div></div>
                  {c.recording_url && (
                    <>
                      <audio controls preload="none" src={`/api/recordings/${c.id}`} />
                      <a className="sub" style={{ display: "inline-flex", gap: 6, alignItems: "center", marginTop: 6 }} href={`/api/recordings/${c.id}?download=1`}><Icon name="download" size={15} /> Call recording</a>
                    </>
                  )}
                </div>
              </div>
            );
          }
          const a = x.act;
          if (x.kind === "sms") {
            const out = a.type === "sms_out";
            return (
              <div key={i}>{sep}
                <div className={`bub ${out ? "bout" : "bin"}`}>{a.body}</div>
                <div className={`bm${out ? " r" : ""}`}>SMS · {fTime(a.occurred_at)}</div>
              </div>
            );
          }
          return (
            <div key={i}>{sep}
              <div className="ev"><div className="evr"><Icon name="note" size={20} /><div><div className="t">Note</div><div>{a.body}</div><div className="sub">{fTime(a.occurred_at)}</div></div></div></div>
            </div>
          );
        })}
      </div>
      {err && <p className="err">{err}</p>}
      <form className="comp" onSubmit={(e) => { e.preventDefault(); setErr(""); start(async () => { const r = await sendSms(leadId, msg); if (r.ok) setMsg(""); else setErr(r.error ?? "SMS failed"); }); }}>
        <input id="sms-input" type="text" placeholder={phone ? "Type a message…" : "Add a phone number to send SMS"} disabled={!phone} value={msg} onChange={(e) => setMsg(e.target.value)} aria-label="SMS message" />
        <button className="send" disabled={pending || !msg.trim()}>{pending ? "…" : "Send"}</button>
      </form>
    </section>
  );
}

const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function AppointmentsPanel({ leadId, appointments }: { leadId: string; appointments: Appointment[] }) {
  const [when, setWhen] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const STATUS = { scheduled: "Scheduled", showed: "Showed", cancelled: "Cancelled", no_show: "No-show" };
  return (
    <>
      {[...appointments].reverse().map((a) => (
        <div className="appt" key={a.id}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <b>{fDate(a.scheduled_for)} · {fTime(a.scheduled_for)}</b><span className="pill">{STATUS[a.status]}</span>
          </div>
          <div className="sub">Booked {fDate(a.booked_at)}{a.is_recovery ? " · rebooked after a cancellation" : ""}{a.notes ? ` · ${a.notes}` : ""}</div>
          {a.status === "scheduled" && (
            <div className="row-actions">
              <button className="btn sm" disabled={pending} onClick={() => start(async () => { await setAppointmentStatus(a.id, "showed"); })}>Showed</button>
              <button className="btn sm" disabled={pending} onClick={() => start(async () => { await setAppointmentStatus(a.id, "no_show"); })}>No-show</button>
              <button className="btn sm danger" disabled={pending} onClick={() => start(async () => { await setAppointmentStatus(a.id, "cancelled"); })}>Cancelled</button>
            </div>
          )}
        </div>
      ))}
      <form className="form" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); setErr(""); start(async () => { const r = await bookAppointment(leadId, new Date(when).toISOString(), notes); if (r.ok) { setWhen(""); setNotes(""); } else setErr(r.error ?? "Couldn't book"); }); }}>
        <div><label htmlFor="appt-when">Book an appointment</label>
          <input id="appt-when" type="datetime-local" value={when} min={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} required /></div>
        <input type="text" placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Appointment notes" />
        {err && <p className="err">{err}</p>}
        <div><button className="btn w" disabled={pending || !when}>Book</button></div>
      </form>
    </>
  );
}

export function DealPanel({ leadId, deal, jobValue }: { leadId: string; deal: Deal | null; jobValue: number | null }) {
  const [state, action, pending] = useActionState(saveDeal.bind(null, leadId), null);
  return (
    <form className="form" action={action} style={{ gap: 8 }}>
      <div className="two-col">
        <div><label htmlFor="d-quote">Quoted value (£)</label><input id="d-quote" name="quoted_value" type="number" min="0" step="50" defaultValue={deal?.quoted_value ?? jobValue ?? ""} /></div>
        <div><label htmlFor="d-cash">Cash collected (£)</label><input id="d-cash" name="amount_collected" type="number" min="0" step="50" defaultValue={deal?.amount_collected ?? ""} /></div>
      </div>
      <div><label htmlFor="d-status">Status</label>
        <select id="d-status" name="status" defaultValue={deal?.status ?? "quoted"}>
          <option value="quoted">Quoted / open</option><option value="won">Won</option><option value="lost">Lost</option>
        </select></div>
      {deal?.closed_at && <p className="sub" style={{ margin: 0 }}>Closed {fDate(deal.closed_at)} · {gbp(deal.amount_collected)} collected</p>}
      {state?.error && <p className="err">{state.error}</p>}
      {state?.message && <p className="ok">{state.message}</p>}
      <div><button className="btn w" disabled={pending}>Save</button></div>
    </form>
  );
}

export function FollowUps({ leadId, items }: { leadId: string; items: Activity[] }) {
  const [when, setWhen] = useState("");
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const open = items.filter((i) => !i.completed_at).sort((a, b) => Date.parse(a.due_at ?? "") - Date.parse(b.due_at ?? ""));
  return (
    <>
      {open.map((f) => {
        const overdue = f.due_at && Date.parse(f.due_at) < Date.now();
        return (
          <div className="appt" key={f.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
            <div><b>{f.body}</b><div className={overdue ? "err" : "sub"} style={{ fontSize: 13 }}>{f.due_at ? `${fDate(f.due_at)} · ${fTime(f.due_at)}` : ""}{overdue ? " · overdue" : ""}</div></div>
            <button className="btn sm" disabled={pending} onClick={() => start(async () => { await completeFollowUp(f.id, leadId); })}>Done</button>
          </div>
        );
      })}
      {!open.length && <p className="sub" style={{ marginTop: 0 }}>No follow-ups due.</p>}
      <form className="form" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addFollowUp(leadId, text, new Date(when).toISOString()); if (r.ok) { setText(""); setWhen(""); } }); }}>
        <input type="text" placeholder="e.g. Call back after 5pm" value={text} onChange={(e) => setText(e.target.value)} aria-label="Follow-up" />
        <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Follow-up due" required />
        <div><button className="btn" disabled={pending || !when}>Add follow-up</button></div>
      </form>
    </>
  );
}
