import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAdSpend } from "./meta";

/** Pull daily ad spend from Meta for the last `days` days and upsert it. */
export async function syncAdSpend(sb: SupabaseClient, days = 7) {
  const until = new Date();
  const since = new Date(until.getTime() - days * 86_400_000);
  const d = (x: Date) => x.toISOString().slice(0, 10);
  try {
    const rows = await fetchAdSpend(d(since), d(until));
    if (rows.length) {
      const { error } = await sb.from("ad_spend").upsert(
        rows.map((r) => ({
          date: r.date_start,
          campaign_id: r.campaign_id, campaign_name: r.campaign_name,
          adset_id: r.adset_id, adset_name: r.adset_name,
          ad_id: r.ad_id, ad_name: r.ad_name,
          spend: Number(r.spend) || 0,
          impressions: Number(r.impressions) || 0,
          clicks: Number(r.clicks) || 0,
        })),
        { onConflict: "date,ad_id" },
      );
      if (error) throw error;
    }
    await sb.from("integrations").update({ last_synced_at: new Date().toISOString(), last_error: null }).eq("provider", "meta");
    return { ok: true as const, rows: rows.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await sb.from("integrations").update({ last_error: msg.slice(0, 500) }).eq("provider", "meta");
    return { ok: false as const, error: msg };
  }
}
