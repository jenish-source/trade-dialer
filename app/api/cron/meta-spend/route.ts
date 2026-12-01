import { supabaseAdmin } from "@/lib/supabase/server";
import { syncAdSpend } from "@/lib/spend";

// Call hourly from a scheduler with: Authorization: Bearer $CRON_SECRET
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const days = Number(new URL(req.url).searchParams.get("days") ?? 7);
  const result = await syncAdSpend(supabaseAdmin(), Math.min(Math.max(days, 1), 90));
  return Response.json(result, { status: result.ok ? 200 : 502 });
}
