import { supabaseAdmin } from "@/lib/supabase/server";
import { readTwilioRequest, twiml, xmlEscape } from "@/lib/twilio";
import { advanceStage, classifyOutboundCall, findOrCreateLeadByPhone, getSettings } from "@/lib/data";
import { appUrl } from "@/lib/env";
import { toE164 } from "@/lib/phone";

/**
 * Voice URL for both the TwiML App (calls from the browser) and the Twilio number (inbound calls).
 * Every call is bridged with <Dial> so we get the answered duration and a dual-channel recording.
 */
export async function POST(req: Request) {
  const p = await readTwilioRequest(req);
  if (!p) return new Response("Bad signature", { status: 403 });
  const sb = supabaseAdmin();
  const base = appUrl();
  const callerId = process.env.TWILIO_PHONE_NUMBER!;
  const dialAttrs = (callId: string) =>
    `answerOnBridge="true" timeout="30" record="record-from-answer-dual" ` +
    `recordingStatusCallback="${base}/api/twilio/recording?callId=${callId}" recordingStatusCallbackEvent="completed" ` +
    `action="${base}/api/twilio/dial-status?callId=${callId}"`;

  // Outbound: placed from the browser dialer
  if (p.From?.startsWith("client:")) {
    const userId = p.From.slice("client:".length);
    const { data: lead } = await sb.from("leads").select("id,phone").eq("id", p.leadId ?? "").maybeSingle();
    if (!lead?.phone) return twiml("<Say>This lead has no phone number.</Say>");
    const settings = await getSettings(sb);
    const kind = await classifyOutboundCall(sb, lead.id, settings.pickup_min_seconds);
    const { data: call, error } = await sb.from("calls").insert({
      lead_id: lead.id, user_id: userId, direction: "outbound", purpose: kind.purpose, attempt: kind.attempt,
      status: "ringing", twilio_call_sid: p.CallSid,
    }).select("id").single();
    if (error) return twiml("<Say>Sorry, the call could not be logged.</Say>");
    await advanceStage(sb, lead.id, "follow_up", userId);
    return twiml(`<Dial callerId="${xmlEscape(callerId)}" ${dialAttrs(call.id)}><Number>${xmlEscape(lead.phone)}</Number></Dial>`);
  }

  // Inbound: someone rang the Twilio number. Ring every team member's browser.
  const from = toE164(p.From);
  if (!from) return twiml("<Say>Sorry, we could not identify your number.</Say>");
  const { id: leadId } = await findOrCreateLeadByPhone(sb, from, "inbound_call");
  const { data: call } = await sb.from("calls").insert({
    lead_id: leadId, direction: "inbound", purpose: "other", attempt: 0, status: "ringing", twilio_call_sid: p.CallSid,
  }).select("id").single();
  const { data: users } = await sb.from("users").select("id");
  if (!call || !users?.length) return twiml("<Say>Sorry, nobody is available right now. We will call you back.</Say>");
  const clients = users.map((u) => `<Client>${xmlEscape(u.id)}</Client>`).join("");
  return twiml(`<Dial ${dialAttrs(call.id)}>${clients}</Dial>`);
}
