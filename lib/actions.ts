"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser, supabaseAdmin } from "./supabase/server";
import { advanceStage, changeStage } from "./data";
import { toE164 } from "./phone";
import { STAGES, type Stage } from "./types";
import { twilioClient } from "./twilio";

const StageZ = z.enum(STAGES);
const money = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(/[£,\s]/g, ""));
  return String(v ?? "").trim() === "" || Number.isNaN(n) ? null : n;
};
const str = (v: FormDataEntryValue | null) => String(v ?? "").trim();

export type ActionResult = { ok: boolean; error?: string; message?: string };

/* ---------- leads ---------- */

export async function createLead(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const phone = toE164(str(fd.get("phone")));
  if (!str(fd.get("first_name")) && !phone) return { ok: false, error: "Add at least a name or a phone number." };
  const answers = str(fd.get("notes_answers"))
    ? [{ question: "Enquiry", answer: str(fd.get("notes_answers")) }]
    : [];
  const { data, error } = await sb.from("leads").insert({
    first_name: str(fd.get("first_name")),
    last_name: str(fd.get("last_name")),
    phone,
    email: str(fd.get("email")) || null,
    postcode: str(fd.get("postcode")).toUpperCase() || null,
    source: "manual",
    campaign_name: str(fd.get("campaign_name")) || null,
    job_value: money(fd.get("job_value")),
    form_answers: answers,
    owner_id: user.id,
  }).select("id").single();
  if (error) return { ok: false, error: error.message };
  await sb.from("activities").insert({ lead_id: data.id, user_id: user.id, type: "created", body: "Added manually" });
  redirect(`/leads/${data.id}`);
}

const ImportRow = z.object({
  first_name: z.string().optional().default(""),
  last_name: z.string().optional().default(""),
  phone: z.string().optional().default(""),
  email: z.string().optional().default(""),
  postcode: z.string().optional().default(""),
  campaign_name: z.string().optional().default(""),
  adset_name: z.string().optional().default(""),
  ad_name: z.string().optional().default(""),
  job_value: z.string().optional().default(""),
  created_at: z.string().optional().default(""),
});

export async function importLeads(rows: unknown[]): Promise<ActionResult & { imported?: number; skipped?: number }> {
  const { sb, user } = await requireUser();
  const parsed = z.array(ImportRow).max(5000).safeParse(rows);
  if (!parsed.success) return { ok: false, error: "The file couldn't be read. Check the column mapping." };
  const clean = parsed.data
    .map((r) => {
      const created = r.created_at ? new Date(r.created_at) : null;
      return {
        first_name: r.first_name.trim(),
        last_name: r.last_name.trim(),
        phone: toE164(r.phone),
        email: r.email.trim() || null,
        postcode: r.postcode.trim().toUpperCase() || null,
        campaign_name: r.campaign_name.trim() || null,
        adset_name: r.adset_name.trim() || null,
        ad_name: r.ad_name.trim() || null,
        job_value: money(r.job_value),
        source: "import" as const,
        owner_id: user.id,
        ...(created && !Number.isNaN(created.getTime()) ? { created_at: created.toISOString() } : {}),
      };
    })
    .filter((r) => r.phone || r.email || r.first_name);

  // Skip phone numbers that already exist
  const phones = clean.map((r) => r.phone).filter(Boolean) as string[];
  const existing = new Set<string>();
  for (let i = 0; i < phones.length; i += 200) {
    const { data } = await sb.from("leads").select("phone").in("phone", phones.slice(i, i + 200));
    data?.forEach((d) => d.phone && existing.add(d.phone));
  }
  const seen = new Set<string>();
  const toInsert = clean.filter((r) => {
    if (!r.phone) return true;
    if (existing.has(r.phone) || seen.has(r.phone)) return false;
    seen.add(r.phone);
    return true;
  });
  let imported = 0;
  for (let i = 0; i < toInsert.length; i += 500) {
    const { data, error } = await sb.from("leads").insert(toInsert.slice(i, i + 500)).select("id,created_at");
    if (error) return { ok: false, error: error.message, imported };
    imported += data.length;
    await sb.from("activities").insert(data.map((d) => ({ lead_id: d.id, user_id: user.id, type: "created", body: "Imported from CSV", occurred_at: d.created_at })));
  }
  revalidatePath("/leads");
  return { ok: true, imported, skipped: rows.length - imported };
}

export async function updateLead(leadId: string, _: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { sb } = await requireUser();
  const { error } = await sb.from("leads").update({
    first_name: str(fd.get("first_name")),
    last_name: str(fd.get("last_name")),
    phone: toE164(str(fd.get("phone"))),
    email: str(fd.get("email")) || null,
    postcode: str(fd.get("postcode")).toUpperCase() || null,
    job_value: money(fd.get("job_value")),
  }).eq("id", leadId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/leads/${leadId}`);
  return { ok: true, message: "Saved" };
}

export async function setStage(leadId: string, stage: Stage): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const s = StageZ.parse(stage);
  await changeStage(sb, leadId, s, user.id);
  if (s === "won") {
    const { data: deal } = await sb.from("deals").select("id,status").eq("lead_id", leadId).maybeSingle();
    if (!deal || deal.status !== "won") {
      const { data: lead } = await sb.from("leads").select("job_value").eq("id", leadId).single();
      await sb.from("deals").upsert(
        { lead_id: leadId, status: "won", quoted_value: lead?.job_value ?? null, amount_collected: lead?.job_value ?? 0, closed_at: new Date().toISOString() },
        { onConflict: "lead_id" },
      );
    }
  }
  revalidatePath("/pipeline");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

export async function bulkSetStage(ids: string[], stage: Stage): Promise<ActionResult> {
  for (const id of ids.slice(0, 500)) await setStage(id, stage);
  revalidatePath("/leads");
  return { ok: true };
}

export async function deleteLead(leadId: string) {
  const { sb } = await requireUser();
  await sb.from("leads").delete().eq("id", leadId);
  redirect("/leads");
}

/* ---------- notes, follow-ups and SMS ---------- */

export async function addNote(leadId: string, body: string): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  if (!body.trim()) return { ok: false, error: "Note is empty" };
  await sb.from("activities").insert({ lead_id: leadId, user_id: user.id, type: "note", body: body.trim() });
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

export async function addFollowUp(leadId: string, body: string, dueAt: string): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return { ok: false, error: "Pick a date and time" };
  await sb.from("activities").insert({ lead_id: leadId, user_id: user.id, type: "follow_up", body: body.trim() || "Follow up", due_at: due.toISOString() });
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

export async function completeFollowUp(activityId: string, leadId: string): Promise<ActionResult> {
  const { sb } = await requireUser();
  await sb.from("activities").update({ completed_at: new Date().toISOString() }).eq("id", activityId);
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

export async function sendSms(leadId: string, body: string): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const text = body.trim();
  if (!text) return { ok: false, error: "Message is empty" };
  const { data: lead } = await sb.from("leads").select("phone").eq("id", leadId).single();
  if (!lead?.phone) return { ok: false, error: "This lead has no phone number" };
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_PHONE_NUMBER) return { ok: false, error: "Twilio is not set up yet (see Integrations)" };
  try {
    const msg = await twilioClient().messages.create({ to: lead.phone, from: process.env.TWILIO_PHONE_NUMBER, body: text });
    await sb.from("activities").insert({ lead_id: leadId, user_id: user.id, type: "sms_out", body: text, twilio_message_sid: msg.sid });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "SMS failed" };
  }
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

/* ---------- appointments ---------- */

export async function bookAppointment(leadId: string, scheduledFor: string, notes: string): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const when = new Date(scheduledFor);
  if (Number.isNaN(when.getTime())) return { ok: false, error: "Pick a date and time" };
  const { data: prev } = await sb.from("appointments").select("id,status").eq("lead_id", leadId).order("booked_at", { ascending: false }).limit(1);
  const last = prev?.[0];
  const { error } = await sb.from("appointments").insert({
    lead_id: leadId, booked_by: user.id, scheduled_for: when.toISOString(), notes: notes.trim() || null,
    is_recovery: last?.status === "cancelled", recovered_from: last?.status === "cancelled" ? last.id : null,
  });
  if (error) return { ok: false, error: error.message };
  await sb.from("activities").insert({ lead_id: leadId, user_id: user.id, type: "appointment", body: "Appointment booked", meta: { scheduled_for: when.toISOString() } });
  const { data: lead } = await sb.from("leads").select("stage").eq("id", leadId).single();
  if (lead && ["new", "follow_up", "lost", "unqualified", "showed"].includes(lead.stage)) await changeStage(sb, leadId, "booked", user.id);
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}

export async function setAppointmentStatus(apptId: string, status: "showed" | "cancelled" | "no_show" | "scheduled"): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const now = new Date().toISOString();
  const { data: appt, error } = await sb.from("appointments").update({
    status,
    cancelled_at: status === "cancelled" ? now : null,
    outcome_at: status === "showed" || status === "no_show" ? now : null,
  }).eq("id", apptId).select("lead_id").single();
  if (error) return { ok: false, error: error.message };
  const label = { showed: "Meeting attended", cancelled: "Appointment cancelled", no_show: "No-show", scheduled: "Appointment reset" }[status];
  await sb.from("activities").insert({ lead_id: appt.lead_id, user_id: user.id, type: "appointment", body: label });
  if (status === "showed") await advanceStage(sb, appt.lead_id, "showed", user.id);
  if (status === "cancelled" || status === "no_show") await changeStage(sb, appt.lead_id, "follow_up", user.id);
  revalidatePath(`/leads/${appt.lead_id}`);
  return { ok: true };
}

/* ---------- deals ---------- */

export async function saveDeal(leadId: string, _: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const status = z.enum(["quoted", "won", "lost"]).parse(str(fd.get("status")) || "quoted");
  const quoted = money(fd.get("quoted_value"));
  const collected = money(fd.get("amount_collected")) ?? 0;
  const { data: prev } = await sb.from("deals").select("status,closed_at").eq("lead_id", leadId).maybeSingle();
  const { error } = await sb.from("deals").upsert({
    lead_id: leadId, status, quoted_value: quoted, amount_collected: collected,
    closed_at: status === "won" ? (prev?.status === "won" ? prev.closed_at : new Date().toISOString()) : null,
  }, { onConflict: "lead_id" });
  if (error) return { ok: false, error: error.message };
  if (quoted != null) await sb.from("leads").update({ job_value: quoted }).eq("id", leadId);
  if (prev?.status !== status) {
    await sb.from("activities").insert({ lead_id: leadId, user_id: user.id, type: "deal", body: status === "won" ? "Deal won" : status === "lost" ? "Deal lost" : "Quote saved", meta: { quoted, collected } });
    if (status === "won") await changeStage(sb, leadId, "won", user.id);
    if (status === "lost") await changeStage(sb, leadId, "lost", user.id);
  }
  revalidatePath(`/leads/${leadId}`);
  return { ok: true, message: "Saved" };
}

/* ---------- settings ---------- */

export async function saveCompany(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { sb } = await requireUser();
  const pickup = Number(fd.get("pickup_min_seconds"));
  const windowDays = Number(fd.get("recovery_window_days"));
  const { error, count } = await sb.from("settings").update({
    company_name: str(fd.get("company_name")) || "My company",
    company_phone: str(fd.get("company_phone")) || null,
    company_email: str(fd.get("company_email")) || null,
    company_address: str(fd.get("company_address")) || null,
    timezone: str(fd.get("timezone")) || "Europe/London",
    pickup_min_seconds: Number.isFinite(pickup) ? Math.max(0, Math.round(pickup)) : 20,
    recovery_window_days: Number.isFinite(windowDays) ? Math.min(Math.max(1, Math.round(windowDays)), 90) : 28,
    updated_at: new Date().toISOString(),
  }, { count: "exact" }).eq("id", 1);
  if (error) return { ok: false, error: error.message };
  if (!count) return { ok: false, error: "Only an admin can change company settings." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved" };
}

export async function savePipeline(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { sb } = await requireUser();
  const pipeline = STAGES.map((key) => ({
    key,
    label: str(fd.get(`label_${key}`)) || key,
    color: /^#[0-9a-f]{6}$/i.test(str(fd.get(`color_${key}`))) ? str(fd.get(`color_${key}`)) : "#e5e7eb",
  }));
  const { error, count } = await sb.from("settings").update({ pipeline, updated_at: new Date().toISOString() }, { count: "exact" }).eq("id", 1);
  if (error) return { ok: false, error: error.message };
  if (!count) return { ok: false, error: "Only an admin can change the pipeline." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved" };
}

export async function saveAccount(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { sb, user } = await requireUser();
  const { error } = await sb.from("users").update({ full_name: str(fd.get("full_name")), phone: str(fd.get("phone")) || null }).eq("id", user.id);
  if (error) return { ok: false, error: error.message };
  const password = str(fd.get("password"));
  if (password) {
    if (password.length < 8) return { ok: false, error: "Use at least 8 characters for the password." };
    const { error: pe } = await sb.auth.updateUser({ password });
    if (pe) return { ok: false, error: pe.message };
  }
  revalidatePath("/settings");
  return { ok: true, message: password ? "Saved, and password changed" : "Saved" };
}

const AdSpend = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date"),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick an end date"),
  campaign: z.string().trim().min(1, "Enter the campaign name"),
  adset: z.string().trim().optional(),
  ad: z.string().trim().optional(),
  amount: z.coerce.number().positive("Enter the amount spent"),
});

/** Record ad spend by hand. The amount is spread evenly across the days from start to end. */
export async function addAdSpend(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireUser();
  const p = AdSpend.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message };
  const { from, to, campaign, amount } = p.data;
  const adset = p.data.adset || null, ad = p.data.ad || null;
  const start = Date.parse(from + "T00:00:00Z"), end = Date.parse(to + "T00:00:00Z");
  if (end < start) return { ok: false, error: "The end date is before the start date" };
  const days = Math.round((end - start) / 864e5) + 1;
  if (days > 366) return { ok: false, error: "Enter at most a year at a time" };
  const key = ["manual", campaign, adset ?? "", ad ?? ""].join("|").toLowerCase();
  const perDay = Math.round((amount / days) * 100) / 100;
  const rows = Array.from({ length: days }, (_, i) => ({
    date: new Date(start + i * 864e5).toISOString().slice(0, 10),
    campaign_id: null, campaign_name: campaign, adset_id: null, adset_name: adset, ad_id: key, ad_name: ad,
    // put any rounding difference on the last day so the total matches exactly
    spend: i === days - 1 ? Math.round((amount - perDay * (days - 1)) * 100) / 100 : perDay,
  }));
  const { error } = await supabaseAdmin().from("ad_spend").upsert(rows, { onConflict: "date,ad_id" });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/integrations");
  revalidatePath("/dashboard");
  return { ok: true, message: `Saved £${amount.toFixed(2)} for ${campaign}${days > 1 ? ` across ${days} days` : ""}` };
}

export async function deleteAdSpend(adKey: string, from: string, to: string): Promise<ActionResult> {
  await requireUser();
  const { error } = await supabaseAdmin().from("ad_spend").delete().eq("ad_id", adKey).gte("date", from).lte("date", to);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/integrations");
  revalidatePath("/dashboard");
  return { ok: true, message: "Deleted" };
}

export async function signOut() {
  const { sb } = await requireUser();
  await sb.auth.signOut();
  redirect("/login");
}
