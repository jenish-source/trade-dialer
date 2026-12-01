export const STAGES = ["new", "follow_up", "booked", "showed", "won", "lost", "unqualified"] as const;
export type Stage = (typeof STAGES)[number];
export type LeadSource = "meta" | "inbound_call" | "manual" | "import" | "webhook";

export type StageConfig = { key: Stage; label: string; color: string };

export const DEFAULT_PIPELINE: StageConfig[] = [
  { key: "new", label: "New Leads", color: "#e5e7eb" },
  { key: "follow_up", label: "Follow-Up", color: "#60a5fa" },
  { key: "booked", label: "Booked", color: "#c4b5fd" },
  { key: "showed", label: "Showed", color: "#fbbf24" },
  { key: "won", label: "Won", color: "#4ade80" },
  { key: "lost", label: "Lost", color: "#9b9ba1" },
  { key: "unqualified", label: "Unqualified", color: "#f87171" },
];

export type Lead = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  postcode: string | null;
  source: LeadSource;
  campaign_id: string | null;
  campaign_name: string | null;
  adset_id: string | null;
  adset_name: string | null;
  ad_id: string | null;
  ad_name: string | null;
  meta_lead_id: string | null;
  form_answers: { question: string; answer: string }[];
  stage: Stage;
  job_value: number | null;
  owner_id: string | null;
  last_activity_at: string;
  last_activity_kind: string | null;
  created_at: string;
  updated_at: string;
};

export type Call = {
  id: string;
  lead_id: string;
  user_id: string | null;
  direction: "outbound" | "inbound";
  purpose: "dial" | "booking" | "recovery" | "other";
  attempt: number;
  status: string;
  answered: boolean;
  duration_sec: number;
  twilio_call_sid: string | null;
  recording_sid: string | null;
  recording_url: string | null;
  recording_duration_sec: number | null;
  started_at: string;
  ended_at: string | null;
};

export type Activity = {
  id: string;
  lead_id: string;
  user_id: string | null;
  type: "created" | "status_change" | "note" | "sms_out" | "sms_in" | "follow_up" | "appointment" | "deal";
  from_stage: Stage | null;
  to_stage: Stage | null;
  body: string | null;
  due_at: string | null;
  completed_at: string | null;
  meta: Record<string, unknown>;
  occurred_at: string;
};

export type Appointment = {
  id: string;
  lead_id: string;
  booked_at: string;
  scheduled_for: string;
  status: "scheduled" | "showed" | "cancelled" | "no_show";
  cancelled_at: string | null;
  outcome_at: string | null;
  is_recovery: boolean;
  recovered_from: string | null;
  notes: string | null;
};

export type Deal = {
  id: string;
  lead_id: string;
  quoted_value: number | null;
  amount_collected: number;
  status: "quoted" | "won" | "lost";
  closed_at: string | null;
  created_at: string;
};

export type Settings = {
  company_name: string;
  company_phone: string | null;
  company_email: string | null;
  company_address: string | null;
  timezone: string;
  currency: string;
  pickup_min_seconds: number;
  recovery_window_days: number;
  pipeline: StageConfig[];
};
