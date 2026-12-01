import type { SupabaseClient } from "@supabase/supabase-js";

/** Fetch rows for many lead ids, 100 at a time, to stay under URL length limits. */
export async function byLeadIds<T>(sb: SupabaseClient, table: string, columns: string, ids: string[], extra?: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    let q = sb.from(table).select(columns).in("lead_id", ids.slice(i, i + 100)).limit(10000);
    if (extra) q = extra(q);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/** Page through a query 1000 rows at a time (Supabase's default cap per request). */
export async function fetchAll<T>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 50000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await make(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
