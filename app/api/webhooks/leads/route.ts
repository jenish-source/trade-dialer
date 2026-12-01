import crypto from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { toE164 } from "@/lib/phone";
import { mapMetaFields } from "@/lib/meta";

const str = z.union([z.string(), z.number()]).transform(String).optional().nullable();

const Body = z.object({
  first_name: str, last_name: str, name: str, full_name: str,
  phone: str, phone_number: str, email: str, postcode: str, post_code: str, zip_code: str,
  // "meta" for Facebook/Instagram lead ads sent on by Make or Zapier; anything else is stored as "webhook"
  source: str,
  // Meta lead ID, used to skip duplicates if the same lead is sent twice
  lead_id: str, leadgen_id: str, id: str,
  created_time: str,
  campaign: str, campaign_name: str, campaign_id: str,
  adset: str, adset_name: str, adset_id: str,
  ad: str, ad_name: str, ad_id: str,
  job_value: z.coerce.number().optional().nullable(),
  // Either { "Question": "Answer" } or Meta's own field_data list
  answers: z.union([z.record(z.string(), z.any()), z.array(z.object({ question: z.string(), answer: z.any() }))]).optional().nullable(),
  field_data: z.array(z.object({ name: z.string(), values: z.array(z.any()).optional() })).optional().nullable(),
});

const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const clean = (s?: string | null) => (s && s.trim() ? s.trim() : null);

/** Incoming lead webhook for Make, Zapier, a website form, or anything that can POST JSON. */
export async function POST(req: Request) {
  const secret = process.env.INBOUND_WEBHOOK_SECRET ?? "";
  const url = new URL(req.url);
  const given = req.headers.get("x-webhook-secret") ?? url.searchParams.get("secret") ?? "";
  if (!secret || !same(given, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });
  const b = parsed.data;

  const meta = b.field_data?.length
    ? mapMetaFields(b.field_data.map((f) => ({ name: f.name, values: (f.values ?? []).map(String) })))
    : null;
  const fullName = clean(b.name) ?? clean(b.full_name) ?? "";
  const [first, ...rest] = fullName.split(/\s+/);
  const phone = toE164(clean(b.phone) ?? clean(b.phone_number) ?? meta?.phone ?? undefined);
  const email = clean(b.email) ?? meta?.email ?? null;
  if (!phone && !email) return Response.json({ error: "phone or email is required" }, { status: 400 });

  const isMeta = b.source?.toLowerCase() === "meta" || !!meta;
  const metaLeadId = clean(b.lead_id) ?? clean(b.leadgen_id) ?? (isMeta ? clean(b.id) : null);
  const answers = Array.isArray(b.answers)
    ? b.answers.map((a) => ({ question: a.question, answer: String(a.answer ?? "") }))
    : Object.entries(b.answers ?? {}).map(([question, answer]) => ({ question, answer: String(answer ?? "") }));
  const formAnswers = [...(meta?.answers ?? []), ...answers].filter((a) => a.answer);
  const created = b.created_time && !Number.isNaN(Date.parse(b.created_time)) ? new Date(b.created_time).toISOString() : undefined;

  const sb = supabaseAdmin();
  if (metaLeadId) {
    const { data: exists } = await sb.from("leads").select("id").eq("meta_lead_id", metaLeadId).maybeSingle();
    if (exists) return Response.json({ id: exists.id, duplicate: true }, { status: 200 });
  }
  const adName = clean(b.ad_name) ?? clean(b.ad);
  const { data, error } = await sb.from("leads").insert({
    first_name: clean(b.first_name) ?? meta?.first_name ?? first ?? "",
    last_name: clean(b.last_name) ?? meta?.last_name ?? rest.join(" "),
    phone, email,
    postcode: (clean(b.postcode) ?? clean(b.post_code) ?? clean(b.zip_code) ?? meta?.postcode)?.toUpperCase() ?? null,
    source: isMeta ? "meta" : "webhook",
    meta_lead_id: metaLeadId,
    campaign_id: clean(b.campaign_id), campaign_name: clean(b.campaign_name) ?? clean(b.campaign),
    adset_id: clean(b.adset_id), adset_name: clean(b.adset_name) ?? clean(b.adset),
    ad_id: clean(b.ad_id), ad_name: adName,
    job_value: b.job_value ?? null,
    form_answers: formAnswers,
    created_at: created,
  }).select("id,created_at").single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  await sb.from("activities").insert({
    lead_id: data.id, type: "created", occurred_at: data.created_at,
    body: isMeta ? `Meta Ads${adName ? ` · ${adName}` : ""}` : "Incoming webhook",
  });
  return Response.json({ id: data.id }, { status: 201 });
}
