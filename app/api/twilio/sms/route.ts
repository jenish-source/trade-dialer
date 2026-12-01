import { supabaseAdmin } from "@/lib/supabase/server";
import { readTwilioRequest, twiml } from "@/lib/twilio";
import { findOrCreateLeadByPhone } from "@/lib/data";
import { toE164 } from "@/lib/phone";

/** Incoming SMS to the Twilio number. */
export async function POST(req: Request) {
  const p = await readTwilioRequest(req);
  if (!p) return new Response("Bad signature", { status: 403 });
  const from = toE164(p.From);
  if (from) {
    const sb = supabaseAdmin();
    const { id } = await findOrCreateLeadByPhone(sb, from, "inbound_call");
    await sb.from("activities").upsert(
      { lead_id: id, type: "sms_in", body: p.Body ?? "", twilio_message_sid: p.MessageSid },
      { onConflict: "twilio_message_sid", ignoreDuplicates: true },
    );
  }
  return twiml("");
}
