"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { ago, fDate, fTime, fullName, initials, SOURCE_LABEL } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import { bulkSetStage } from "@/lib/actions";
import type { Lead, Stage, StageConfig } from "@/lib/types";

type Params = { tab: string; q: string; source: string; stage: string; campaign: string; sort: string; dir: string };
const TABS: [string, string][] = [["all", "All"], ["meta", "Meta leads"], ["inbound", "Inbound calls"], ["tocall", "Needs a call"], ["booked", "Booked"]];
const avc = (n: string) => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 40% 28%)`; };

export function LeadsTable({ rows, total, page, per, params, campaigns, pipeline }: {
  rows: Lead[]; total: number; page: number; per: number; params: Params; campaigns: string[]; pipeline: StageConfig[];
}) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [showF, setShowF] = useState(Boolean(params.source || params.stage || params.campaign));
  const [q, setQ] = useState(params.q);
  const [pending, start] = useTransition();
  const label = (s: Stage) => pipeline.find((p) => p.key === s)?.label ?? s;
  const color = (s: Stage) => pipeline.find((p) => p.key === s)?.color ?? "#ddd";
  const pages = Math.max(1, Math.ceil(total / per));

  const go = (patch: Partial<Params & { page: string; per: string }>) => {
    const next = new URLSearchParams();
    const merged: Record<string, string> = { ...params, page: String(page), per: String(per), ...patch };
    if (!("page" in patch)) merged.page = "1";
    for (const [k, v] of Object.entries(merged)) if (v && !(k === "tab" && v === "all") && !(k === "page" && v === "1") && !(k === "per" && v === "25")) next.set(k, v);
    router.push(`/leads?${next.toString()}`);
    setSel(new Set());
  };

  useEffect(() => {
    if (q === params.q) return;
    const id = setTimeout(() => go({ q }), 350);
    return () => clearTimeout(id);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const th = (k: string, t: string) => (
    <th className="sh" onClick={() => go({ sort: k, dir: params.sort === k && params.dir === "desc" ? "asc" : params.sort === k ? "desc" : k === "created" || k === "last" ? "desc" : "asc" })}>
      {t}<span className="arr">{params.sort === k ? (params.dir === "asc" ? "↑" : "↓") : "↕"}</span>
    </th>
  );
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const nf = [params.source, params.stage, params.campaign].filter(Boolean).length;

  return (
    <>
      <div className="stabs">{TABS.map(([k, t]) => <button key={k} className={params.tab === k ? "on" : ""} onClick={() => go({ tab: k })}>{t}</button>)}</div>
      <div className="card" style={{ padding: 12 }}>
        <div className="bar" style={{ margin: "0 0 10px" }}>
          <button className="btn" onClick={() => setShowF(!showF)}><Icon name="filter" size={15} /> Filters{nf ? ` (${nf})` : ""}</button>
          <span className="cpill">{total} leads</span>
          {sel.size > 0 && (
            <span className="selbar">{sel.size} selected
              <select aria-label="Move selected to stage" style={{ width: "auto" }} value="" disabled={pending}
                onChange={(e) => { const s = e.target.value as Stage; if (!s) return; start(async () => { await bulkSetStage([...sel], s); setSel(new Set()); router.refresh(); }); }}>
                <option value="">Move to stage…</option>
                {pipeline.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <button className="btn" onClick={() => setSel(new Set())}>Clear</button>
            </span>
          )}
          <div className="sp" />
          <input type="search" placeholder="Search name, phone, email or postcode" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} aria-label="Search leads" />
        </div>
        {showF && (
          <div className="tools">
            <select aria-label="Source" value={params.source} onChange={(e) => go({ source: e.target.value })}>
              <option value="">Any source</option>
              {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Campaign" value={params.campaign} onChange={(e) => go({ campaign: e.target.value })}>
              <option value="">Any campaign</option>
              {campaigns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Stage" value={params.stage} onChange={(e) => go({ stage: e.target.value })}>
              <option value="">Any stage</option>
              {pipeline.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </div>
        )}
        <div className="scroll"><table className="ct gt">
          <thead><tr>
            <th style={{ width: 36 }}><input type="checkbox" aria-label="Select all on this page" checked={allSel}
              onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
            {th("name", "Lead name")}{th("phone", "Phone")}{th("email", "Email")}{th("postcode", "Postcode")}
            {th("created", "Created")}{th("last", "Last activity")}<th>Tags</th>{th("stage", "Stage")}
          </tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id} onClick={(e) => { if ((e.target as HTMLElement).closest("input")) return; router.push(`/leads/${l.id}`); }}>
                <td><input type="checkbox" aria-label={`Select ${fullName(l)}`} checked={sel.has(l.id)}
                  onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(l.id) : n.delete(l.id); setSel(n); }} /></td>
                <td><span className="cn"><span className="av sm" style={{ background: avc(fullName(l)) }}>{initials(l)}</span><b>{fullName(l)}</b></span></td>
                <td>{l.phone && <span className="cn"><Icon name="phone" size={14} />{displayPhone(l.phone)}</span>}</td>
                <td>{l.email && <span className="cn"><Icon name="mail" size={14} />{l.email}</span>}</td>
                <td>{l.postcode}</td>
                <td>{fDate(l.created_at)} {fTime(l.created_at)}</td>
                <td><span className="cn">{l.last_activity_kind === "call" ? <Icon name="phone" size={14} /> : l.last_activity_kind === "sms" ? <Icon name="sms" size={14} /> : null}<span suppressHydrationWarning>{ago(l.last_activity_at)}</span></span></td>
                <td><span className="tag">{SOURCE_LABEL[l.source]?.toLowerCase()}</span>{l.campaign_name && <> <span className="tag">{l.campaign_name.toLowerCase()}</span></>}</td>
                <td><span className="pill" style={{ color: color(l.stage) }}>{label(l.stage)}</span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="sub">No leads yet. Connect Meta or Twilio under Integrations, or add and import leads with the buttons above.</td></tr>}
          </tbody>
        </table></div>
        <div className="pager">
          <span className="sub">Page {page} of {pages}</span><div className="sp" />
          <select aria-label="Rows per page" style={{ width: "auto" }} value={per} onChange={(e) => go({ per: e.target.value })}>
            {[25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <button className="btn" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })}>Prev</button>
          <span className="cpill">{page}</span>
          <button className="btn" disabled={page >= pages} onClick={() => go({ page: String(page + 1) })}>Next</button>
        </div>
      </div>
    </>
  );
}
