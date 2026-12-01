import twilio from "twilio";
import { appUrl } from "./env";

export const twilioClient = () => twilio(process.env.TWILIO_ACCOUNT_SID!, process.env.TWILIO_AUTH_TOKEN!);

/** Read a Twilio webhook's form body and check its signature. Returns null if the signature is wrong. */
export async function readTwilioRequest(req: Request): Promise<Record<string, string> | null> {
  const form = await req.formData();
  const params: Record<string, string> = {};
  form.forEach((v, k) => (params[k] = String(v)));
  const u = new URL(req.url);
  const url = appUrl() + u.pathname + u.search;
  const sig = req.headers.get("x-twilio-signature") ?? "";
  const ok = twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN ?? "", sig, url, params);
  return ok ? params : null;
}

export const twiml = (xml: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${xml}</Response>`, {
    headers: { "Content-Type": "text/xml" },
  });

export const xmlEscape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
