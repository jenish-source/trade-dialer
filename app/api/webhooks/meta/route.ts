import { supabaseAdmin } from "@/lib/supabase/server";
import { fetchMetaLead, mapMetaFields, verifyMetaSignature } from "@/lib/meta";
import { toE164 } from "@/lib/phone";

// Meta calls this once to verify the webhook
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === process.env.META_VERIFY_TOKEN) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

// New lead form submissions
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return new Response("Bad signature", { status: 401 });
  }
  const body = JSON.parse(raw) as { entry?: { changes?: { field: string; value: { leadgen_id?: string } }[] }[] };
  const sb = supabaseAdmin();
  const ids = (body.entry ?? []).flatMap((e) => e.changes ?? []).filter((c) => c.field === "leadgen" && c.value.leadgen_id).map((c) => c.value.leadgen_id!);

  for (const id of ids) {
    try {
      const { data: exists } = await sb.from("leads").select("id").eq("meta_lead_id", id).maybeSingle();
      if (exists) continue;
      const ml = await fetchMetaLead(id);
      const f = mapMetaFields(ml.field_data);
      const { data: lead, error } = await sb.from("leads").insert({
        first_name: f.first_name, last_name: f.last_name,
        phone: toE164(f.phone), email: f.email ?? null, postcode: f.postcode?.toUpperCase() ?? null,
        source: "meta", meta_lead_id: ml.id,
        campaign_id: ml.campaign_id ?? null, campaign_name: ml.campaign_name ?? null,
        adset_id: ml.adset_id ?? null, adset_name: ml.adset_name ?? null,
        ad_id: ml.ad_id ?? null, ad_name: ml.ad_name ?? null,
        form_answers: f.answers,
        created_at: ml.created_time ? new Date(ml.created_time).toISOString() : undefined,
      }).select("id,created_at").single();
      if (error) throw error;
      await sb.from("activities").insert({ lead_id: lead.id, type: "created", body: `Meta Ads · ${ml.ad_name ?? ""}`.trim(), occurred_at: lead.created_at });
    } catch (e) {
      await sb.from("integrations").update({ last_error: `Lead ${id}: ${e instanceof Error ? e.message : e}`.slice(0, 500) }).eq("provider", "meta");
    }
  }
  return new Response("ok");
}
