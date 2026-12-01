"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Call, Device } from "@twilio/voice-sdk";
import { mmss } from "@/lib/format";
import { Sidebar } from "./Sidebar";

type Target = { leadId: string; name: string; phone: string };
type DialerApi = { call: (t: Target) => void; ready: boolean; busy: boolean; status: string };

const Ctx = createContext<DialerApi>({ call: () => {}, ready: false, busy: false, status: "" });
export const useDialer = () => useContext(Ctx);

/** Holds one Twilio Voice device for the whole app, for outbound and inbound calls in the browser. */
export function DialerProvider({ children, company }: { children: React.ReactNode; company: string }) {
  const router = useRouter();
  const device = useRef<Device | null>(null);
  const [status, setStatus] = useState("Calling: connecting…");
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState<{ call: Call; label: string; started: number | null } | null>(null);
  const [incoming, setIncoming] = useState<Call | null>(null);
  const [muted, setMuted] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/voice/token");
      if (!res.ok) {
        setStatus(res.status === 503 ? "Calling: Twilio not set up" : "Calling: unavailable");
        return;
      }
      const { token } = await res.json();
      const { Device } = await import("@twilio/voice-sdk");
      if (cancelled) return;
      const d = new Device(token, { closeProtection: true, codecPreferences: ["opus", "pcmu"] as never });
      d.on("registered", () => { setReady(true); setStatus("Calling: ready"); });
      d.on("error", (e: { message?: string }) => setStatus(`Calling: ${e.message ?? "error"}`));
      d.on("incoming", (c: Call) => {
        setIncoming(c);
        c.on("cancel", () => setIncoming(null));
        c.on("disconnect", () => setIncoming(null));
      });
      d.on("tokenWillExpire", async () => {
        const r = await fetch("/api/voice/token");
        if (r.ok) d.updateToken((await r.json()).token);
      });
      await d.register();
      device.current = d;
    })().catch((e) => setStatus(`Calling: ${e instanceof Error ? e.message : "error"}`));
    return () => { cancelled = true; device.current?.destroy(); };
  }, []);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [active]);

  const finish = useCallback(() => {
    setActive(null);
    setMuted(false);
    // Twilio posts the call result a moment after hang-up
    router.refresh();
    setTimeout(() => router.refresh(), 3000);
  }, [router]);

  const call = useCallback(async (t: Target) => {
    const d = device.current;
    if (!d || active) return;
    const c = await d.connect({ params: { leadId: t.leadId, To: t.phone } });
    setActive({ call: c, label: `${t.name} · ${t.phone}`, started: null });
    c.on("accept", () => setActive((a) => (a ? { ...a, started: Date.now() } : a)));
    c.on("disconnect", finish);
    c.on("cancel", finish);
    c.on("error", finish);
  }, [active, finish]);

  const accept = () => {
    if (!incoming) return;
    const c = incoming;
    c.accept();
    setIncoming(null);
    setActive({ call: c, label: c.parameters.From ?? "Inbound call", started: Date.now() });
    c.on("disconnect", finish);
  };

  const secs = active?.started ? Math.floor((Date.now() - active.started) / 1000) : 0;

  return (
    <Ctx.Provider value={{ call, ready, busy: Boolean(active), status }}>
      <Sidebar company={company} dialState={status} />
      {children}
      {incoming && (
        <div className="incoming" role="alertdialog" aria-label="Incoming call">
          <div><b>Incoming call</b><div style={{ fontSize: 13 }}>{incoming.parameters.From}</div></div>
          <button className="accept" onClick={accept}>Answer</button>
          <button className="btn sm" style={{ color: "#000", background: "#eee" }} onClick={() => { incoming.reject(); setIncoming(null); }}>Decline</button>
        </div>
      )}
      {active && (
        <div className="callbar">
          <div><b>{active.started ? "On call" : "Calling…"}</b><div style={{ fontSize: 13 }}>{active.label}{active.started ? ` · ${mmss(secs)}` : ""}</div></div>
          <button className="mute" onClick={() => { active.call.mute(!muted); setMuted(!muted); }}>{muted ? "Unmute" : "Mute"}</button>
          <button className="hang" onClick={() => active.call.disconnect()}>Hang up</button>
        </div>
      )}
    </Ctx.Provider>
  );
}
