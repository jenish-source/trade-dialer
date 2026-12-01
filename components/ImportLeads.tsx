"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { importLeads } from "@/lib/actions";

const FIELDS: [string, string, RegExp][] = [
  ["first_name", "First name", /^(first.?name|first|forename|given)/i],
  ["last_name", "Last name", /^(last.?name|surname|last|family)/i],
  ["full_name", "Full name (split automatically)", /^(full.?name|name|contact.?name)$/i],
  ["phone", "Phone", /(phone|mobile|tel)/i],
  ["email", "Email", /e-?mail/i],
  ["postcode", "Postcode", /(post.?code|zip)/i],
  ["campaign_name", "Campaign", /campaign/i],
  ["adset_name", "Ad set", /ad.?set/i],
  ["ad_name", "Ad", /^ad(.?name)?$/i],
  ["job_value", "Job value", /(value|amount|price)/i],
  ["created_at", "Created date", /(created|date)/i],
];

/** Small CSV parser that handles quoted fields, commas and newlines inside quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export function ImportLeads() {
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<Record<string, number>>({});
  const [result, setResult] = useState<string>("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const header = rows[0] ?? [];
  const body = rows.slice(1);

  const onFile = async (f: File | undefined) => {
    setResult(""); setError("");
    if (!f) return;
    const parsed = parseCsv(await f.text());
    setRows(parsed);
    const m: Record<string, number> = {};
    for (const [key, , re] of FIELDS) {
      const idx = (parsed[0] ?? []).findIndex((h, i) => re.test(h.trim()) && !Object.values(m).includes(i));
      if (idx >= 0) m[key] = idx;
    }
    setMap(m);
  };

  const mapped = useMemo(() => body.map((r) => {
    const get = (k: string) => (map[k] != null ? (r[map[k]] ?? "").trim() : "");
    let first = get("first_name"), last = get("last_name");
    if (!first && !last && get("full_name")) { const [a, ...b] = get("full_name").split(/\s+/); first = a ?? ""; last = b.join(" "); }
    return { first_name: first, last_name: last, phone: get("phone"), email: get("email"), postcode: get("postcode"),
      campaign_name: get("campaign_name"), adset_name: get("adset_name"), ad_name: get("ad_name"), job_value: get("job_value"), created_at: get("created_at") };
  }), [body, map]);

  return (
    <div className="form" style={{ maxWidth: "none" }}>
      <p className="muted" style={{ margin: 0 }}>Upload a CSV file, for example an export from GoHighLevel or a spreadsheet. Leads whose phone number is already in Trade Dialer are skipped.</p>
      <div><label htmlFor="csv">CSV file</label><input id="csv" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} /></div>
      {header.length > 0 && (
        <>
          <h3 style={{ margin: "8px 0 0" }}>Match your columns</h3>
          <div className="grid2" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
            {FIELDS.map(([key, label]) => (
              <div key={key}><label htmlFor={`map-${key}`}>{label}</label>
                <select id={`map-${key}`} value={map[key] ?? ""} onChange={(e) => setMap({ ...map, [key]: e.target.value === "" ? undefined! : Number(e.target.value) })}>
                  <option value="">Not in file</option>
                  {header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select></div>
            ))}
          </div>
          <h3 style={{ margin: "8px 0 0" }}>Preview ({body.length} rows)</h3>
          <div className="scroll"><table><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Postcode</th><th>Campaign</th></tr></thead><tbody>
            {mapped.slice(0, 5).map((r, i) => <tr key={i}><td>{`${r.first_name} ${r.last_name}`}</td><td>{r.phone}</td><td>{r.email}</td><td>{r.postcode}</td><td>{r.campaign_name}</td></tr>)}
          </tbody></table></div>
          {error && <p className="err">{error}</p>}
          {result && <p className="ok">{result} <Link href="/leads">View leads</Link></p>}
          <div><button className="btn w" disabled={pending || !body.length} onClick={() => start(async () => {
            const r = await importLeads(mapped);
            if (!r.ok) setError(r.error ?? "Import failed");
            else setResult(`Imported ${r.imported} leads${r.skipped ? `, skipped ${r.skipped} (duplicates or empty rows)` : ""}.`);
          })}>{pending ? "Importing…" : `Import ${body.length} leads`}</button></div>
        </>
      )}
    </div>
  );
}
