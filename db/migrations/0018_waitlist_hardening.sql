-- Waitlist hardening: canonical-email dedupe + abuse metadata.
alter table public.waitlist add column if not exists canonical_email text;
alter table public.waitlist add column if not exists ip_hash text;
alter table public.waitlist add column if not exists user_agent text;
update public.waitlist set canonical_email = lower(email) where canonical_email is null;
alter table public.waitlist alter column canonical_email set not null;
alter table public.waitlist alter column canonical_email set default '';
create unique index if not exists waitlist_canonical_email_idx on public.waitlist(canonical_email);
create index if not exists waitlist_created_idx on public.waitlist(created_at desc);
