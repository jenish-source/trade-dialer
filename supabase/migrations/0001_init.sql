-- Trade Dialer core schema: eight core tables plus a one-row settings table.

create extension if not exists pgcrypto;

-- Pipeline stages. Lost and Unqualified are alternative outcomes, not steps.
do $$ begin
  create type lead_stage as enum ('new', 'follow_up', 'booked', 'showed', 'won', 'lost', 'unqualified');
exception when duplicate_object then null; end $$;

-- 1. Users: login and account information (one row per Supabase auth user)
create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  phone text,
  role text not null default 'agent' check (role in ('admin', 'agent')),
  created_at timestamptz not null default now()
);

-- 2. Leads: contact details and acquisition source
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  first_name text not null default '',
  last_name text not null default '',
  phone text,                       -- E.164, e.g. +447700900101
  email text,
  postcode text,
  source text not null default 'manual' check (source in ('meta', 'inbound_call', 'manual', 'import', 'webhook')),
  campaign_id text, campaign_name text,
  adset_id text, adset_name text,
  ad_id text, ad_name text,
  meta_lead_id text unique,
  form_answers jsonb not null default '[]'::jsonb,   -- [{ "question": "...", "answer": "..." }]
  stage lead_stage not null default 'new',
  job_value numeric(12, 2),
  owner_id uuid references public.users (id) on delete set null,
  last_activity_at timestamptz not null default now(),
  last_activity_kind text,                -- 'call' | 'sms' | 'note' | ...
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_phone_idx on public.leads (phone);
create index if not exists leads_stage_idx on public.leads (stage);
create index if not exists leads_last_activity_idx on public.leads (last_activity_at desc);
create index if not exists leads_ad_idx on public.leads (campaign_id, adset_id, ad_id);

-- 3. Calls: attempts, duration, outcomes and recordings
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  user_id uuid references public.users (id) on delete set null,
  direction text not null check (direction in ('outbound', 'inbound')),
  -- dial: trying to reach a new lead; booking: follow-up to book; recovery: after a cancellation
  purpose text not null default 'dial' check (purpose in ('dial', 'booking', 'recovery', 'other')),
  attempt int not null default 1,
  status text not null default 'initiated',   -- Twilio status: initiated, ringing, completed, no-answer, busy, failed, canceled
  answered boolean not null default false,
  duration_sec int not null default 0,
  twilio_call_sid text unique,
  recording_sid text,
  recording_url text,
  recording_duration_sec int,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists calls_lead_idx on public.calls (lead_id, started_at);

-- 4. Activities: status changes, notes, SMS and follow-ups
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  user_id uuid references public.users (id) on delete set null,
  type text not null check (type in ('created', 'status_change', 'note', 'sms_out', 'sms_in', 'follow_up', 'appointment', 'deal')),
  from_stage lead_stage,
  to_stage lead_stage,
  body text,
  due_at timestamptz,          -- for follow-up reminders
  completed_at timestamptz,
  twilio_message_sid text unique,
  meta jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);
create index if not exists activities_lead_idx on public.activities (lead_id, occurred_at);

-- 5. Appointments: bookings, cancellations and meeting outcomes
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  booked_by uuid references public.users (id) on delete set null,
  booked_at timestamptz not null default now(),
  scheduled_for timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'showed', 'cancelled', 'no_show')),
  cancelled_at timestamptz,
  outcome_at timestamptz,
  is_recovery boolean not null default false,       -- rebooked after a cancellation
  recovered_from uuid references public.appointments (id) on delete set null,
  notes text
);
create index if not exists appointments_lead_idx on public.appointments (lead_id, booked_at);

-- 6. Deals: quoted values, closed jobs and revenue
create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  quoted_value numeric(12, 2),
  amount_collected numeric(12, 2) not null default 0,
  status text not null default 'quoted' check (status in ('quoted', 'won', 'lost')),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists deals_lead_uidx on public.deals (lead_id);

-- 7. Ad spend: campaign, ad set and ad-level spend per day
create table if not exists public.ad_spend (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  campaign_id text, campaign_name text,
  adset_id text, adset_name text,
  ad_id text not null, ad_name text,
  spend numeric(12, 2) not null default 0,
  impressions int not null default 0,
  clicks int not null default 0,
  unique (date, ad_id)
);
create index if not exists ad_spend_date_idx on public.ad_spend (date);

-- 8. Integrations: non-secret config and references to where secrets live
create table if not exists public.integrations (
  provider text primary key check (provider in ('meta', 'twilio', 'webhook')),
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,     -- never store raw secrets here
  secret_refs text[] not null default '{}',      -- names of the environment variables that hold the secrets
  last_synced_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
insert into public.integrations (provider, secret_refs) values
  ('meta', array['META_APP_SECRET', 'META_ACCESS_TOKEN', 'META_VERIFY_TOKEN']),
  ('twilio', array['TWILIO_AUTH_TOKEN', 'TWILIO_API_KEY_SECRET']),
  ('webhook', array['INBOUND_WEBHOOK_SECRET'])
on conflict (provider) do nothing;

-- Company details and pipeline configuration (single row)
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'My company',
  company_phone text,
  company_email text,
  company_address text,
  timezone text not null default 'Europe/London',
  currency text not null default 'GBP',
  pickup_min_seconds int not null default 20,     -- answered calls shorter than this don't count as a pickup
  recovery_window_days int not null default 28,
  pipeline jsonb not null default '[
    {"key":"new","label":"New Leads","color":"#e5e7eb"},
    {"key":"follow_up","label":"Follow-Up","color":"#60a5fa"},
    {"key":"booked","label":"Booked","color":"#c4b5fd"},
    {"key":"showed","label":"Showed","color":"#fbbf24"},
    {"key":"won","label":"Won","color":"#4ade80"},
    {"key":"lost","label":"Lost","color":"#9b9ba1"},
    {"key":"unqualified","label":"Unqualified","color":"#f87171"}
  ]'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- Keep leads.updated_at fresh
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create or replace function public.lead_defaults() returns trigger language plpgsql as $$
begin new.last_activity_at = new.created_at; return new; end $$;
drop trigger if exists leads_defaults on public.leads;
create trigger leads_defaults before insert on public.leads for each row execute function public.lead_defaults();
drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();

-- Keep leads.last_activity_at current for sorting the lead list
create or replace function public.bump_lead_activity() returns trigger language plpgsql security definer set search_path = public as $$
declare at timestamptz; kind text;
begin
  if tg_table_name = 'calls' then at := new.started_at; kind := 'call';
  else at := new.occurred_at; kind := case when new.type in ('sms_in', 'sms_out') then 'sms' else new.type end;
  end if;
  update public.leads set last_activity_at = greatest(last_activity_at, at), last_activity_kind = kind
  where id = new.lead_id and last_activity_at <= at;
  return new;
end $$;
drop trigger if exists calls_bump on public.calls;
create trigger calls_bump after insert on public.calls for each row execute function public.bump_lead_activity();
drop trigger if exists activities_bump on public.activities;
create trigger activities_bump after insert on public.activities for each row execute function public.bump_lead_activity();

-- Create a users row for each new auth user. The first user becomes admin.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''),
          case when exists (select 1 from public.users) then 'agent' else 'admin' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Row level security: signed-in team members can work with all CRM data.
-- Webhooks use the service role key on the server, which bypasses RLS.
alter table public.users enable row level security;
alter table public.leads enable row level security;
alter table public.calls enable row level security;
alter table public.activities enable row level security;
alter table public.appointments enable row level security;
alter table public.deals enable row level security;
alter table public.ad_spend enable row level security;
alter table public.integrations enable row level security;
alter table public.settings enable row level security;

do $$
declare t text;
begin
  foreach t in array array['leads', 'calls', 'activities', 'appointments', 'deals'] loop
    execute format('drop policy if exists team_all on public.%I', t);
    execute format('create policy team_all on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

drop policy if exists users_read on public.users;
create policy users_read on public.users for select to authenticated using (true);
drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists ad_spend_read on public.ad_spend;
create policy ad_spend_read on public.ad_spend for select to authenticated using (true);

drop policy if exists integrations_read on public.integrations;
create policy integrations_read on public.integrations for select to authenticated using (true);

drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select to authenticated using (true);
drop policy if exists settings_admin_write on public.settings;
create policy settings_admin_write on public.settings for update to authenticated
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
  with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));
