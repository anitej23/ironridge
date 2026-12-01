-- =====================================================================
-- Iron Ridge Hauling Services — Supabase database setup
-- Run this whole file in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run again (it skips or replaces what already exists).
--
-- SECURITY MODEL (see SECURITY.md)
--   * The public website can NOT read or write any table directly.
--   * Quote requests and feedback go through Edge Functions, which check
--     spam protection, validate every field and rate limit by IP.
--   * Only accounts listed in public.admins (Tommy) can read or change data.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Requests: every quote request, which later becomes a job
-- ---------------------------------------------------------------------
create table if not exists public.requests (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  -- from the customer (quote form)
  name             text not null check (char_length(name) between 1 and 120),
  phone            text not null check (char_length(phone) between 7 and 30),
  email            text check (email is null or char_length(email) <= 200),
  service          text not null check (service in ('junk_removal','moving','both')),
  area             text not null check (area in ('nova','blacksburg')),
  preferred_date   date,
  pickup_address   text not null check (char_length(pickup_address) <= 300),
  dropoff_address  text check (dropoff_address is null or char_length(dropoff_address) <= 300),
  items            text not null check (char_length(items) <= 3000),
  access_notes     text check (access_notes is null or char_length(access_notes) <= 2000),
  referral_source  text check (referral_source is null or referral_source in ('friend','google','instagram','facebook','flyer','repeat','other')),
  referral_code    text check (referral_code is null or char_length(referral_code) <= 50),
  photo_paths      text[] not null default '{}' check (cardinality(photo_paths) <= 6),
  channel          text not null default 'website' check (channel in ('website','call','text','facebook','other')),

  -- from Tommy (owner dashboard)
  status           text not null default 'new' check (status in ('new','quoted','booked','completed','lost')),
  quote_amount     numeric(10,2) check (quote_amount is null or quote_amount >= 0),
  final_price      numeric(10,2) check (final_price is null or final_price >= 0),
  expenses         numeric(10,2) check (expenses is null or expenses >= 0),
  job_date         date,
  on_time          boolean,
  paid             boolean not null default false,
  notes            text check (notes is null or char_length(notes) <= 5000),

  -- from the customer after the job (feedback page)
  feedback_token   uuid not null default gen_random_uuid(),
  feedback_score   smallint check (feedback_score between 1 and 5),
  feedback_comment text check (feedback_comment is null or char_length(feedback_comment) <= 2000),
  feedback_at      timestamptz
);

-- Columns added after the first version (safe if they already exist)
alter table public.requests add column if not exists updated_at timestamptz not null default now();
alter table public.requests add column if not exists feedback_token uuid not null default gen_random_uuid();
alter table public.requests add column if not exists feedback_comment text;
alter table public.requests add column if not exists feedback_at timestamptz;
alter table public.requests add column if not exists channel text not null default 'website'
  check (channel in ('website','call','text','facebook','other'));

create index if not exists requests_created_at_idx on public.requests (created_at desc);
create index if not exists requests_status_idx on public.requests (status);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists requests_touch on public.requests;
create trigger requests_touch before update on public.requests
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 2. Rate limiting log (hashed IPs only, never raw IP addresses)
-- ---------------------------------------------------------------------
create table if not exists public.submission_log (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  kind       text not null default 'quote',
  created_at timestamptz not null default now()
);
create index if not exists submission_log_lookup_idx on public.submission_log (ip_hash, kind, created_at desc);

-- ---------------------------------------------------------------------
-- 3. Admins (Tommy). Add his user id after his account exists (step 7).
-- ---------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------
alter table public.requests       enable row level security;
alter table public.admins         enable row level security;
alter table public.submission_log enable row level security;

-- Remove the old v1 policy that let the public insert directly
drop policy if exists "public can submit requests" on public.requests;

drop policy if exists "admins read requests" on public.requests;
create policy "admins read requests" on public.requests
  for select to authenticated using (public.is_admin());

-- Tommy can add jobs that came in by call, text or Facebook message
drop policy if exists "admins add requests" on public.requests;
create policy "admins add requests" on public.requests
  for insert to authenticated with check (public.is_admin());

drop policy if exists "admins update requests" on public.requests;
create policy "admins update requests" on public.requests
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins delete requests" on public.requests;
create policy "admins delete requests" on public.requests
  for delete to authenticated using (public.is_admin());

drop policy if exists "admins see admins" on public.admins;
create policy "admins see admins" on public.admins
  for select to authenticated using (public.is_admin());

-- submission_log has RLS on and NO policies: only Edge Functions (service role) touch it.

-- Belt and braces: the anonymous role gets no table privileges at all
revoke all on public.requests, public.admins, public.submission_log from anon;

-- ---------------------------------------------------------------------
-- 5. Photo storage: private bucket. Uploads only through one-time signed
--    upload links from the submit-request function. Only admins can view.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quote-photos', 'quote-photos', false, 8388608,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public can upload quote photos" on storage.objects;

drop policy if exists "admins can view quote photos" on storage.objects;
create policy "admins can view quote photos" on storage.objects
  for select to authenticated using (bucket_id = 'quote-photos' and public.is_admin());

drop policy if exists "admins can delete quote photos" on storage.objects;
create policy "admins can delete quote photos" on storage.objects
  for delete to authenticated using (bucket_id = 'quote-photos' and public.is_admin());

-- ---------------------------------------------------------------------
-- 6. Housekeeping: clear rate-limit rows older than 7 days.
--    Run manually now and then, or schedule it (Database > Cron).
-- ---------------------------------------------------------------------
create or replace function public.purge_old_submission_logs() returns void
language sql security definer set search_path = public as $$
  delete from public.submission_log where created_at < now() - interval '7 days';
$$;
revoke all on function public.purge_old_submission_logs() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. After Tommy's account exists (Authentication > Users > Add user):
-- ---------------------------------------------------------------------
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'TOMMY_ADMIN_EMAIL_HERE';
