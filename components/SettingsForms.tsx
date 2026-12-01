"use client";
import { useActionState, useTransition, useState } from "react";
import { saveAccount, saveCompany, savePipeline, addAdSpend, deleteAdSpend, type ActionResult } from "@/lib/actions";
import type { Settings, StageConfig } from "@/lib/types";

const Msg = ({ s }: { s: ActionResult | null }) => (s?.error ? <p className="err">{s.error}</p> : s?.message ? <p className="ok">{s.message}</p> : null);

export function CompanyForm({ settings, disabled }: { settings: Settings; disabled: boolean }) {
  const [state, action, pending] = useActionState(saveCompany, null);
  return (
    <form className="form" action={action}>
      <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 12 }}>
        <div><label htmlFor="company_name">Company name</label><input id="company_name" name="company_name" type="text" defaultValue={settings.company_name} /></div>
        <div className="two-col">
          <div><label htmlFor="company_phone">Phone</label><input id="company_phone" name="company_phone" type="tel" defaultValue={settings.company_phone ?? ""} /></div>
          <div><label htmlFor="company_email">Email</label><input id="company_email" name="company_email" type="email" defaultValue={settings.company_email ?? ""} /></div>
        </div>
        <div><label htmlFor="company_address">Address</label><textarea className="in" id="company_address" name="company_address" rows={2} defaultValue={settings.company_address ?? ""} /></div>
        <div><label htmlFor="timezone">Time zone</label><input id="timezone" name="timezone" type="text" defaultValue={settings.timezone} /></div>
        <div className="two-col">
          <div><label htmlFor="pickup_min_seconds">Count a call as a pickup after (seconds)</label><input id="pickup_min_seconds" name="pickup_min_seconds" type="number" min="0" defaultValue={settings.pickup_min_seconds} /></div>
          <div><label htmlFor="recovery_window_days">Cancellation recovery window (days)</label><input id="recovery_window_days" name="recovery_window_days" type="number" min="1" max="90" defaultValue={settings.recovery_window_days} /></div>
        </div>
        <Msg s={state} />
        <div><button className="btn w" disabled={pending}>Save</button></div>
      </fieldset>
    </form>
  );
}

export function PipelineForm({ pipeline, disabled }: { pipeline: StageConfig[]; disabled: boolean }) {
  const [state, action, pending] = useActionState(savePipeline, null);
  return (
    <form className="form" action={action}>
      <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 10 }}>
        {pipeline.map((p) => (
          <div key={p.key} style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input type="color" name={`color_${p.key}`} defaultValue={p.color} aria-label={`${p.label} colour`} />
            <input type="text" name={`label_${p.key}`} defaultValue={p.label} aria-label={`Name for ${p.key} stage`} />
          </div>
        ))}
        <Msg s={state} />
        <div><button className="btn w" disabled={pending}>Save pipeline</button></div>
      </fieldset>
    </form>
  );
}

export function AccountForm({ email, name, phone }: { email: string; name: string; phone: string }) {
  const [state, action, pending] = useActionState(saveAccount, null);
  return (
    <form className="form" action={action}>
      <div><label htmlFor="acc-email">Email</label><input id="acc-email" type="email" value={email} disabled /></div>
      <div className="two-col">
        <div><label htmlFor="full_name">Name</label><input id="full_name" name="full_name" type="text" defaultValue={name} /></div>
        <div><label htmlFor="acc-phone">Mobile</label><input id="acc-phone" name="phone" type="tel" defaultValue={phone} /></div>
      </div>
      <div><label htmlFor="password">New password (leave blank to keep)</label><input id="password" name="password" type="password" minLength={8} autoComplete="new-password" /></div>
      <Msg s={state} />
      <div><button className="btn w" disabled={pending}>Save</button></div>
    </form>
  );
}

type SpendDefaults = { from?: string; to?: string; campaign?: string; adset?: string; ad?: string };

export function AdSpendForm({ campaigns, defaults = {} }: { campaigns: string[]; defaults?: SpendDefaults }) {
  const [state, action, pending] = useActionState(addAdSpend, null);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form className="form" action={action} style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
        <label><div className="fl">From</div><input type="date" name="from" defaultValue={defaults.from ?? today} required /></label>
        <label><div className="fl">To</div><input type="date" name="to" defaultValue={defaults.to ?? today} required /></label>
        <label><div className="fl">Amount spent (£)</div><input type="number" name="amount" step="0.01" min="0.01" required placeholder="250.00" /></label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
        <label><div className="fl">Campaign</div><input type="text" name="campaign" list="spend-campaigns" required placeholder="Roofing" defaultValue={defaults.campaign} /></label>
        <label><div className="fl">Ad set (optional)</div><input type="text" name="adset" placeholder="Bristol" defaultValue={defaults.adset} /></label>
        <label><div className="fl">Ad (optional)</div><input type="text" name="ad" placeholder="Ad 1" defaultValue={defaults.ad} /></label>
      </div>
      <datalist id="spend-campaigns">{campaigns.map((c) => <option key={c} value={c} />)}</datalist>
      <div><button className="btn w" disabled={pending}>{pending ? "Saving…" : "Add ad spend"}</button></div>
      <Msg s={state} />
    </form>
  );
}

export function DeleteSpendButton({ adKey, from, to }: { adKey: string; from: string; to: string }) {
  const [pending, start] = useTransition();
  return <button className="btn sm danger" disabled={pending} onClick={() => start(async () => { await deleteAdSpend(adKey, from, to); })}>{pending ? "…" : "Delete"}</button>;
}
