-- Security: internal credit and metering functions are security definer and were
-- callable by anyone holding the public anon key through /rest/v1/rpc. Only the
-- server (service role) and the database cron (postgres) may call them.
-- RLS helper functions from 0002 are deliberately left alone: policies need them.

revoke execute on function public.reserve_credits(uuid, uuid, numeric, uuid) from public, anon, authenticated;
revoke execute on function public.settle_credits(uuid, uuid, numeric, numeric, uuid) from public, anon, authenticated;
revoke execute on function public.grant_credits(uuid, numeric, text, text) from public, anon, authenticated;
revoke execute on function public.project_spend(uuid) from public, anon, authenticated;
revoke execute on function public.agency_credits_today(uuid) from public, anon, authenticated;
revoke execute on function public.agency_runs_last_minute(uuid) from public, anon, authenticated;
revoke execute on function public.cfai_neurons_today() from public, anon, authenticated;
revoke execute on function public.spend_since(timestamptz) from public, anon, authenticated;
revoke execute on function public.budget_check_http() from public, anon, authenticated;

grant execute on function public.reserve_credits(uuid, uuid, numeric, uuid) to service_role;
grant execute on function public.settle_credits(uuid, uuid, numeric, numeric, uuid) to service_role;
grant execute on function public.grant_credits(uuid, numeric, text, text) to service_role;
grant execute on function public.project_spend(uuid) to service_role;
grant execute on function public.agency_credits_today(uuid) to service_role;
grant execute on function public.agency_runs_last_minute(uuid) to service_role;
grant execute on function public.cfai_neurons_today() to service_role;
grant execute on function public.spend_since(timestamptz) to service_role;
grant execute on function public.budget_check_http() to service_role;
