import crypto from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { toE164 } from "@/lib/phone";

const Body = z.object({
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  name: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  postcode: z.string().optional(),
  campaign: z.string().optional(),
  adset: z.string().optional(),
  ad: z.string().optional(),
  job_value: z.number().optional(),
  answers: z.record(z.string(), z.string()).optional(),
});

const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Generic incoming webhook, e.g. from Zapier, Make or a website form. */
export async function POST(req: Request) {
  const secret = process.env.INBOUND_WEBHOOK_SECRET ?? "";
  const given = req.headers.get("x-webhook-secret") ?? "";
  if (!secret || !same(given, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });
  const b = parsed.data;
  const [first, ...rest] = (b.name ?? "").trim().split(/\s+/);
  const phone = toE164(b.phone);
  if (!phone && !b.email) return Response.json({ error: "phone or email is required" }, { status: 400 });

  const sb = supabaseAdmin();
  const { data, error } = await sb.from("leads").insert({
    first_name: b.first_name ?? first ?? "",
    last_name: b.last_name ?? rest.join(" "),
    phone, email: b.email ?? null, postcode: b.postcode?.toUpperCase() ?? null,
    source: "webhook",
    campaign_name: b.campaign ?? null, adset_name: b.adset ?? null, ad_name: b.ad ?? null,
    job_value: b.job_value ?? null,
    form_answers: Object.entries(b.answers ?? {}).map(([question, answer]) => ({ question, answer })),
  }).select("id").single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  await sb.from("activities").insert({ lead_id: data.id, type: "created", body: "Incoming webhook" });
  return Response.json({ id: data.id }, { status: 201 });
}
