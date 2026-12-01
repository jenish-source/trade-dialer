import crypto from "node:crypto";

const graph = (path: string) => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? "v23.0"}/${path}`;

export function verifyMetaSignature(raw: string, header: string | null) {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const a = Buffer.from(header.slice(7), "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

type FieldData = { name: string; values: string[] }[];
export type MetaLead = {
  id: string;
  created_time: string;
  field_data: FieldData;
  ad_id?: string; ad_name?: string;
  adset_id?: string; adset_name?: string;
  campaign_id?: string; campaign_name?: string;
};

export async function fetchMetaLead(leadgenId: string): Promise<MetaLead> {
  const fields = "created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name";
  const res = await fetch(graph(`${leadgenId}?fields=${fields}`), {
    headers: { Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}` },
  });
  if (!res.ok) throw new Error(`Meta lead fetch failed: ${res.status} ${await res.text()}`);
  return res.json();
}

const STANDARD: Record<string, string> = {
  full_name: "full_name", first_name: "first_name", last_name: "last_name",
  phone_number: "phone", phone: "phone", email: "email",
  post_code: "postcode", zip_code: "postcode", postcode: "postcode", zip: "postcode",
};

/** Split Meta form fields into contact details and custom question answers. */
export function mapMetaFields(fields: FieldData) {
  const out: Record<string, string> = {};
  const answers: { question: string; answer: string }[] = [];
  for (const f of fields) {
    const key = STANDARD[f.name.toLowerCase()];
    const value = (f.values ?? []).join(", ");
    if (key) out[key] = value;
    else answers.push({ question: f.name.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()).replace(/\?*$/, "?"), answer: value.replace(/_/g, " ") });
  }
  if (out.full_name && !out.first_name) {
    const [first, ...rest] = out.full_name.trim().split(/\s+/);
    out.first_name = first ?? "";
    out.last_name = rest.join(" ");
  }
  return { first_name: out.first_name ?? "", last_name: out.last_name ?? "", phone: out.phone, email: out.email, postcode: out.postcode, answers };
}

export type SpendRow = {
  date_start: string;
  campaign_id: string; campaign_name: string;
  adset_id: string; adset_name: string;
  ad_id: string; ad_name: string;
  spend: string; impressions?: string; clicks?: string;
};

/** Daily ad-level spend for a date range (YYYY-MM-DD), following pagination. */
export async function fetchAdSpend(since: string, until: string): Promise<SpendRow[]> {
  const account = process.env.META_AD_ACCOUNT_ID!;
  const params = new URLSearchParams({
    level: "ad",
    time_increment: "1",
    fields: "campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,clicks",
    time_range: JSON.stringify({ since, until }),
    limit: "500",
  });
  let url: string | null = graph(`${account.startsWith("act_") ? account : "act_" + account}/insights?${params}`);
  const rows: SpendRow[] = [];
  while (url) {
    const res: Response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}` } });
    if (!res.ok) throw new Error(`Meta insights failed: ${res.status} ${await res.text()}`);
    const body: { data: SpendRow[]; paging?: { next?: string } } = await res.json();
    rows.push(...body.data);
    url = body.paging?.next ?? null;
  }
  return rows;
}

type PageResult = { id: string; name: string; ok: boolean; error?: string };

/**
 * Subscribe every Page the system user can manage to this app's leadgen webhook.
 * Uses META_ACCESS_TOKEN to list the Pages and their Page tokens, so nobody has to use the Graph API Explorer.
 */
export async function subscribePagesToLeadgen(): Promise<PageResult[]> {
  const res = await fetch(graph("me/accounts?fields=id,name,access_token&limit=100"), {
    headers: { Authorization: `Bearer ${process.env.META_ACCESS_TOKEN}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? `Meta returned ${res.status}`);
  const pages = (body.data ?? []) as { id: string; name: string; access_token?: string }[];
  if (!pages.length) throw new Error("The access token can't see any Facebook Pages. In Business Settings, assign your Page to the system user with Full control.");
  return Promise.all(pages.map(async (p): Promise<PageResult> => {
    if (!p.access_token) return { id: p.id, name: p.name, ok: false, error: "no Page token (give the system user Full control of this Page)" };
    const r = await fetch(graph(`${p.id}/subscribed_apps`), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ subscribed_fields: "leadgen", access_token: p.access_token }),
    });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.success ? { id: p.id, name: p.name, ok: true } : { id: p.id, name: p.name, ok: false, error: j?.error?.message ?? `Meta returned ${r.status}` };
  }));
}
