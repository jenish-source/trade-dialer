"use client";
import { useActionState, useTransition, useState } from "react";
import { saveAccount, saveCompany, savePipeline, syncSpendNow, connectMetaPages, type ActionResult } from "@/lib/actions";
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

export function SyncSpendButton({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ActionResult | null>(null);
  return (
    <div>
      <button className="btn" disabled={disabled || pending} onClick={() => start(async () => setRes(await syncSpendNow()))}>
        {pending ? "Syncing…" : "Sync last 30 days of ad spend"}
      </button>
      <Msg s={res} />
    </div>
  );
}

export function ConnectPagesButton({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ActionResult | null>(null);
  return (
    <div>
      <button className="btn" disabled={disabled || pending} onClick={() => start(async () => setRes(await connectMetaPages()))}>
        {pending ? "Connecting…" : "Connect Facebook Page for leads"}
      </button>
      <Msg s={res} />
    </div>
  );
}
