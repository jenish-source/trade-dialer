"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { setStage } from "@/lib/actions";
import { ago, gbp } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import type { Stage, StageConfig } from "@/lib/types";

export type Card = {
  id: string; name: string; phone: string | null; stage: Stage; value: number | null; service: string | null; source: string;
  calls: number; sms: number; notes: number; upcoming: string | null; lastActivity: string; created: string;
};

const badge = (s: Stage) =>
  s === "won" ? <span className="bdg won">WON</span>
  : s === "lost" ? <span className="bdg">LOST</span>
  : s === "unqualified" ? <span className="bdg">UNQUALIFIED</span>
  : <span className="bdg open">OPEN</span>;

export function Board({ cards: initial, pipeline }: { cards: Card[]; pipeline: StageConfig[] }) {
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [view, setView] = useState<"board" | "list">("board");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"recent" | "created" | "value">("recent");
  const [collapsed, setCollapsed] = useState<Set<Stage>>(new Set());
  const [over, setOver] = useState<Stage | null>(null);
  const [, start] = useTransition();
  useEffect(() => setCards(initial), [initial]);

  const visible = useMemo(() => {
    const t = q.toLowerCase();
    const cmp = { recent: (a: Card, b: Card) => Date.parse(b.lastActivity) - Date.parse(a.lastActivity), created: (a: Card, b: Card) => Date.parse(b.created) - Date.parse(a.created), value: (a: Card, b: Card) => (b.value ?? 0) - (a.value ?? 0) }[sort];
    return cards.filter((c) => !t || `${c.name} ${c.phone ?? ""} ${c.service ?? ""} ${c.source}`.toLowerCase().includes(t)).sort(cmp);
  }, [cards, q, sort]);

  const move = (id: string, to: Stage) => {
    const card = cards.find((c) => c.id === id);
    if (!card || card.stage === to) return;
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage: to, lastActivity: new Date().toISOString() } : c)));
    start(async () => { await setStage(id, to); router.refresh(); });
  };

  const total = visible.length;
  return (
    <>
      <div className="pageh"><h1>Pipeline</h1></div>
      <div className="bar">
        <select aria-label="Pipeline" style={{ width: "auto" }}><option>Sales pipeline</option></select>
        <span className="cpill">{total} opportunities</span>
        <div className="sp" />
        <div className="seg">
          <button className={view === "board" ? "on" : ""} onClick={() => setView("board")} aria-label="Board view"><Icon name="grid" size={16} /></button>
          <button className={view === "list" ? "on" : ""} onClick={() => setView("list")} aria-label="List view"><Icon name="list" size={16} /></button>
        </div>
      </div>
      <div className="bar">
        <select aria-label="Sort" style={{ width: "auto" }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="recent">Sort: last activity</option><option value="created">Sort: newest</option><option value="value">Sort: highest value</option>
        </select>
        <div className="sp" />
        <input type="search" placeholder="Search opportunities" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} aria-label="Search opportunities" />
      </div>

      {view === "board" ? (
        <div className="board">
          {pipeline.map((st) => {
            const list = visible.filter((c) => c.stage === st.key);
            const sum = list.reduce((s, c) => s + (c.value ?? 0), 0);
            const dropProps = {
              onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(st.key); },
              onDragLeave: () => setOver(null),
              onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); move(e.dataTransfer.getData("text/plain"), st.key); },
            };
            if (collapsed.has(st.key)) {
              return (
                <div key={st.key} className={`col collapsed${over === st.key ? " drop" : ""}`} {...dropProps}>
                  <button className="colbtn" aria-label={`Expand ${st.label}`} onClick={() => { const n = new Set(collapsed); n.delete(st.key); setCollapsed(n); }}><Icon name="right" size={16} /></button>
                  <div className="vname"><b style={{ color: st.color }}>{st.label}</b> <span className="sub">{list.length}</span></div>
                </div>
              );
            }
            return (
              <div key={st.key} className={`col${over === st.key ? " drop" : ""}`} {...dropProps}>
                <div className="colh">
                  <div><b style={{ color: st.color }}>{st.label}</b><div className="sub">{list.length} opportunit{list.length === 1 ? "y" : "ies"} · {gbp(sum)}</div></div>
                  <button className="colbtn" aria-label={`Collapse ${st.label}`} onClick={() => setCollapsed(new Set(collapsed).add(st.key))}><Icon name="left" size={16} /></button>
                </div>
                <div className="colb">
                  {list.map((c) => (
                    <div key={c.id} className="lc" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)} onClick={() => router.push(`/leads/${c.id}`)}>
                      <div className="lch"><span className="n">{c.name}</span>{badge(c.stage)}</div>
                      <div className="lcf">
                        {c.service && <><span>Service</span><span>{c.service}</span></>}
                        <span>Value</span><span>{gbp(c.value)}</span>
                        <span>Source</span><span>{c.source}</span>
                      </div>
                      <div className="icons">
                        <span className="ico" title="Calls"><Icon name="phone" size={15} />{c.calls > 0 && <i>{c.calls}</i>}</span>
                        <span className="ico" title="SMS"><Icon name="sms" size={15} />{c.sms > 0 && <i>{c.sms}</i>}</span>
                        <span className="ico" title="Notes"><Icon name="note" size={15} />{c.notes > 0 && <i>{c.notes}</i>}</span>
                        <span className={`ico${c.upcoming ? " hot" : ""}`} title={c.upcoming ? "Upcoming appointment" : "No upcoming appointment"}><Icon name="cal" size={15} /></span>
                        <span className="ago" suppressHydrationWarning>{ago(c.lastActivity)}</span>
                      </div>
                    </div>
                  ))}
                  {!list.length && <p className="sub" style={{ textAlign: "center" }}>No opportunities</p>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card" style={{ padding: "6px 10px" }}><div className="scroll"><table className="ct">
          <thead><tr><th>Opportunity</th><th>Stage</th><th>Value</th><th>Source</th><th>Phone</th><th>Last activity</th></tr></thead>
          <tbody>{visible.map((c) => {
            const st = pipeline.find((p) => p.key === c.stage);
            return (
              <tr key={c.id} onClick={() => router.push(`/leads/${c.id}`)}>
                <td><b style={{ fontWeight: 600 }}>{c.name}</b></td>
                <td><select aria-label={`Stage for ${c.name}`} value={c.stage} onClick={(e) => e.stopPropagation()} onChange={(e) => move(c.id, e.target.value as Stage)} style={{ width: "auto", color: st?.color }}>
                  {pipeline.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></td>
                <td>{gbp(c.value)}</td><td>{c.source}</td><td>{displayPhone(c.phone)}</td><td suppressHydrationWarning>{ago(c.lastActivity)}</td>
              </tr>
            );
          })}</tbody>
        </table></div></div>
      )}
      <p className="sub">Drag a card to another stage to move it. Moving a lead to Won records a won deal using its job value. Won, Lost and Unqualified leads leave the board after 90 days without activity.</p>
    </>
  );
}
