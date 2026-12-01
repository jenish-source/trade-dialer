-- Newer Supabase projects don't grant API roles access to tables created in SQL.
-- Without these grants, signed-in users get "permission denied for table leads".
-- Row level security (0001_init.sql) still decides which rows each role can see or change.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.leads, public.calls, public.activities, public.appointments, public.deals to authenticated;
grant select, update on public.users, public.settings to authenticated;
grant select on public.ad_spend, public.integrations to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;
