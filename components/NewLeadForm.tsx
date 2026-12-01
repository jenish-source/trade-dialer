"use client";
import { useActionState } from "react";
import { createLead } from "@/lib/actions";

export function NewLeadForm() {
  const [state, action, pending] = useActionState(createLead, null);
  return (
    <form className="form" action={action}>
      <div className="two-col">
        <div><label htmlFor="first_name">First name</label><input id="first_name" name="first_name" type="text" autoComplete="off" /></div>
        <div><label htmlFor="last_name">Last name</label><input id="last_name" name="last_name" type="text" autoComplete="off" /></div>
      </div>
      <div className="two-col">
        <div><label htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" placeholder="07700 900101" /></div>
        <div><label htmlFor="email">Email</label><input id="email" name="email" type="email" /></div>
      </div>
      <div className="two-col">
        <div><label htmlFor="postcode">Postcode</label><input id="postcode" name="postcode" type="text" /></div>
        <div><label htmlFor="job_value">Job value (£)</label><input id="job_value" name="job_value" type="number" min="0" step="50" /></div>
      </div>
      <div><label htmlFor="campaign_name">Campaign or source (optional)</label><input id="campaign_name" name="campaign_name" type="text" placeholder="e.g. Referral, Checkatrade" /></div>
      <div><label htmlFor="notes_answers">What do they need?</label><textarea className="in" id="notes_answers" name="notes_answers" rows={3} /></div>
      {state?.error && <p className="err">{state.error}</p>}
      <div><button className="btn w" disabled={pending}>{pending ? "Saving…" : "Add lead"}</button></div>
    </form>
  );
}
