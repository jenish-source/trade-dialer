import { supabaseAdmin } from "@/lib/supabase/server";
import { readTwilioRequest } from "@/lib/twilio";

/** Recording status callback: store where the recording lives. */
export async function POST(req: Request) {
  const p = await readTwilioRequest(req);
  if (!p) return new Response("Bad signature", { status: 403 });
  if (p.RecordingStatus && p.RecordingStatus !== "completed") return new Response("ok");
  const callId = new URL(req.url).searchParams.get("callId");
  await supabaseAdmin().from("calls").update({
    recording_sid: p.RecordingSid,
    recording_url: p.RecordingUrl,
    recording_duration_sec: Number(p.RecordingDuration ?? 0),
  }).eq("id", callId ?? "");
  return new Response("ok");
}
