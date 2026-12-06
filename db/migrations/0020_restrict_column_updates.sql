-- Security: RLS lets a manager update their own agency row and member rows, but without
-- column limits a manager could set plan, plan_status or Stripe ids straight from the
-- browser and skip billing. Server routes use the service role, so they are unaffected.
-- Column-level privileges: agencies may only change `name`; members may only change `role`
-- (the only column the app updates with a user session, in /api/team/role).

revoke update on public.agencies from anon, authenticated;
grant update (name) on public.agencies to authenticated;

revoke update on public.members from anon, authenticated;
grant update (role) on public.members to authenticated;

-- Nothing in the app inserts or deletes these rows with a user session.
revoke insert, delete on public.agencies from anon, authenticated;
revoke insert, delete on public.members from anon, authenticated;
