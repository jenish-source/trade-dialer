import { supabaseAdmin } from "@/lib/supabase/server";
import { readTwilioRequest, twiml } from "@/lib/twilio";
import { advanceStage } from "@/lib/data";

/** <Dial action>: runs when the bridged call ends. Records whether it was answered and for how long. */
export async function POST(req: Request) {
  const p = await readTwilioRequest(req);
  if (!p) return new Response("Bad signature", { status: 403 });
  const callId = new URL(req.url).searchParams.get("callId");
  const sb = supabaseAdmin();
  const status = p.DialCallStatus ?? "completed";
  const answered = status === "completed" || status === "answered";
  const { data: call } = await sb.from("calls").update({
    status,
    answered,
    duration_sec: Number(p.DialCallDuration ?? 0),
    ended_at: new Date().toISOString(),
  }).eq("id", callId ?? "").select("lead_id,direction").single();

  if (call?.direction === "inbound") {
    if (answered) await advanceStage(sb, call.lead_id, "follow_up", null);
    else return twiml("<Say>Sorry we missed your call. We will ring you back shortly.</Say>");
  }
  return twiml("");
}
