const TZ = "Europe/London";

export const gbp = (n: number | null | undefined) =>
  n == null ? "—" : "£" + Math.round(n).toLocaleString("en-GB");
export const pct = (a: number, b: number) =>
  b ? `${(Math.round((a / b) * 1000) / 10).toString().replace(/\.0$/, "")}%` : "—";
export const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
export const fMinutes = (m: number | null | undefined) =>
  m == null ? "—" : m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${(Math.round(m / 6) / 10).toString().replace(/\.0$/, "")}h` : `${Math.round(m / 144) / 10}d`;
export const fDays = (d: number | null | undefined) =>
  d == null ? "—" : `${(Math.round(d * 10) / 10).toString().replace(/\.0$/, "")}d`;
export const fDate = (s: string | number) =>
  new Date(s).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
export const fTime = (s: string | number) =>
  new Date(s).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
export const fDayLong = (s: string | number) =>
  new Date(s).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
export const ago = (s: string | number) => {
  const m = Math.max(0, (Date.now() - new Date(s).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${Math.round(m)}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
export const fullName = (l: { first_name: string; last_name: string }) =>
  `${l.first_name} ${l.last_name}`.trim() || "Unnamed lead";
export const initials = (l: { first_name: string; last_name: string }) =>
  ((l.first_name[0] ?? "") + (l.last_name[0] ?? "")).toUpperCase() || "?";
export const SOURCE_LABEL: Record<string, string> = {
  meta: "Meta Ads",
  inbound_call: "Inbound call",
  manual: "Manual",
  import: "Import",
  webhook: "Webhook",
};
