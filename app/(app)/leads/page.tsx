import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data";
import { Icon } from "@/components/Icon";
import { LeadsTable } from "@/components/LeadsTable";
import type { Lead } from "@/lib/types";

type SP = Promise<Record<string, string | undefined>>;
const SORTS: Record<string, string> = {
  name: "first_name", phone: "phone", email: "email", postcode: "postcode",
  created: "created_at", last: "last_activity_at", stage: "stage", value: "job_value",
};

export default async function LeadsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  const settings = await getSettings(sb);
  const per = [25, 50, 100].includes(Number(sp.per)) ? Number(sp.per) : 25;
  const page = Math.max(1, Number(sp.page) || 1);
  const sort = SORTS[sp.sort ?? ""] ? sp.sort! : "created";
  const asc = sp.dir === "asc";

  let q = sb.from("leads").select("*", { count: "exact" });
  const tab = sp.tab ?? "all";
  if (tab === "meta") q = q.eq("source", "meta");
  if (tab === "inbound") q = q.eq("source", "inbound_call");
  if (tab === "tocall") q = q.in("stage", ["new", "follow_up"]);
  if (tab === "booked") q = q.eq("stage", "booked");
  if (sp.source) q = q.eq("source", sp.source);
  if (sp.stage) q = q.eq("stage", sp.stage);
  if (sp.campaign) q = q.eq("campaign_name", sp.campaign);
  if (sp.q) {
    const term = sp.q.replace(/[%,()]/g, " ").trim();
    const digits = term.replace(/\D/g, "");
    const ors = [`first_name.ilike.%${term}%`, `last_name.ilike.%${term}%`, `email.ilike.%${term}%`, `postcode.ilike.%${term}%`];
    if (digits.length >= 4) ors.push(`phone.ilike.%${digits.replace(/^0/, "")}%`);
    q = q.or(ors.join(","));
  }
  q = q.order(SORTS[sort], { ascending: asc, nullsFirst: false }).range((page - 1) * per, page * per - 1);
  const [{ data, count }, { data: camps }] = await Promise.all([
    q,
    sb.from("leads").select("campaign_name").not("campaign_name", "is", null).limit(5000),
  ]);
  const campaigns = [...new Set((camps ?? []).map((c) => c.campaign_name as string))].sort();

  return (
    <>
      <div className="pageh" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <h1>Leads</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <Link className="btn" href="/leads/import"><Icon name="upload" size={15} /> Import</Link>
          <Link className="btn w" href="/leads/new"><Icon name="plus" size={15} /> Add lead</Link>
        </div>
      </div>
      <LeadsTable
        rows={(data ?? []) as Lead[]}
        total={count ?? 0}
        page={page}
        per={per}
        params={{ tab, q: sp.q ?? "", source: sp.source ?? "", stage: sp.stage ?? "", campaign: sp.campaign ?? "", sort, dir: asc ? "asc" : "desc" }}
        campaigns={campaigns}
        pipeline={settings.pipeline}
      />
    </>
  );
}
