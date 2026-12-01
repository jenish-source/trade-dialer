import { supabaseServer } from "@/lib/supabase/server";

/** Streams a call recording from Twilio to signed-in users, so Twilio credentials stay on the server. */
export async function GET(req: Request, ctx: { params: Promise<{ callId: string }> }) {
  const { callId } = await ctx.params;
  const sb = await supabaseServer();
  const { data: call } = await sb.from("calls").select("recording_url").eq("id", callId).maybeSingle();
  if (!call?.recording_url) return new Response("Not found", { status: 404 });
  const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
  const headers: Record<string, string> = { Authorization: `Basic ${auth}` };
  const range = req.headers.get("range");
  if (range) headers.Range = range;
  const upstream = await fetch(`${call.recording_url}.mp3`, { headers });
  const out = new Headers({ "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=3600" });
  for (const h of ["content-length", "content-range", "accept-ranges"]) {
    const v = upstream.headers.get(h);
    if (v) out.set(h, v);
  }
  if (new URL(req.url).searchParams.has("download")) out.set("Content-Disposition", `attachment; filename="call-${callId}.mp3"`);
  return new Response(upstream.body, { status: upstream.status, headers: out });
}
