export const appUrl = () => (process.env.PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const ENV_GROUPS = {
  supabase: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
  twilio: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET", "TWILIO_TWIML_APP_SID", "TWILIO_PHONE_NUMBER"],
  webhook: ["INBOUND_WEBHOOK_SECRET"],
} as const;

/** Which env vars are set, without ever returning their values. */
export function envStatus(group: keyof typeof ENV_GROUPS) {
  return ENV_GROUPS[group].map((name) => ({ name, set: Boolean(process.env[name]) }));
}
