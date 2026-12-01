import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_PIPELINE, type Settings, type Stage } from "./types";

export async function getSettings(sb: SupabaseClient): Promise<Settings> {
  const { data } = await sb.from("settings").select("*").eq("id", 1).maybeSingle();
  return {
    company_name: data?.company_name ?? "My company",
    company_phone: data?.company_phone ?? null,
    company_email: data?.company_email ?? null,
    company_address: data?.company_address ?? null,
    timezone: data?.timezone ?? "Europe/London",
    currency: data?.currency ?? "GBP",
    pickup_min_seconds: data?.pickup_min_seconds ?? 20,
    recovery_window_days: data?.recovery_window_days ?? 28,
    pipeline: Array.isArray(data?.pipeline) && data.pipeline.length === 7 ? data.pipeline : DEFAULT_PIPELINE,
  };
}

/** Move a lead to a stage and record the change in its activity history. */
export async function changeStage(sb: SupabaseClient, leadId: string, to: Stage, userId: string | null) {
  const { data: lead } = await sb.from("leads").select("stage").eq("id", leadId).single();
  if (!lead || lead.stage === to) return;
  await sb.from("leads").update({ stage: to }).eq("id", leadId);
  await sb.from("activities").insert({ lead_id: leadId, user_id: userId, type: "status_change", from_stage: lead.stage, to_stage: to });
}

/** Moves forward automatically (new → follow_up) but never backwards or out of an outcome. */
export async function advanceStage(sb: SupabaseClient, leadId: string, to: Stage, userId: string | null) {
  const order: Stage[] = ["new", "follow_up", "booked", "showed", "won"];
  const { data: lead } = await sb.from("leads").select("stage").eq("id", leadId).single();
  if (!lead) return;
  const from = order.indexOf(lead.stage);
  if (from === -1 && to !== "booked") return; // lost/unqualified only leave on a new booking
  if (from !== -1 && order.indexOf(to) <= from) return;
  await changeStage(sb, leadId, to, userId);
}

/** Decide what kind of call this is, for the dashboard's dial and follow-up tables. */
export async function classifyOutboundCall(sb: SupabaseClient, leadId: string, pickupMinSeconds: number) {
  const [{ data: calls }, { data: appts }] = await Promise.all([
    sb.from("calls").select("direction,purpose,answered,duration_sec").eq("lead_id", leadId).order("started_at"),
    sb.from("appointments").select("status,booked_at").eq("lead_id", leadId).order("booked_at"),
  ]);
  const list = calls ?? [];
  const picked = list.some((c) => c.answered && c.duration_sec >= pickupMinSeconds);
  const latest = (appts ?? []).at(-1);
  if (!picked) {
    return { purpose: "dial" as const, attempt: list.filter((c) => c.direction === "outbound" && c.purpose === "dial").length + 1 };
  }
  if (latest?.status === "cancelled") {
    return { purpose: "recovery" as const, attempt: list.filter((c) => c.purpose === "recovery").length + 1 };
  }
  if (!latest) {
    return { purpose: "booking" as const, attempt: list.filter((c) => c.purpose === "booking").length + 1 };
  }
  return { purpose: "other" as const, attempt: 1 };
}

/** Find a lead by phone number, or create one (used for inbound calls and SMS). */
export async function findOrCreateLeadByPhone(sb: SupabaseClient, phone: string, source: "inbound_call" | "webhook" = "inbound_call") {
  const { data: existing } = await sb.from("leads").select("id").eq("phone", phone).order("created_at", { ascending: false }).limit(1);
  if (existing?.length) return { id: existing[0].id as string, created: false };
  const { data, error } = await sb.from("leads").insert({ phone, source, first_name: "", last_name: "" }).select("id").single();
  if (error) throw error;
  await sb.from("activities").insert({ lead_id: data.id, type: "created", body: source === "inbound_call" ? "Called the Twilio number" : null });
  return { id: data.id as string, created: true };
}
