-- Run this in Supabase: SQL Editor -> New query -> paste -> Run.  Safe to re-run.
--
-- BEFORE the first run, replace CHANGE_ME below (once) with the password you type on the site
-- to add notes. After that, re-running never overwrites it. To change it later:
-- Table Editor -> app_secret -> edit the password cell (works on a phone).

-- ---------- the notes password (the website can never read this table) ----------
create table if not exists public.app_secret (
  id       int primary key default 1 check (id = 1),
  password text not null
);
alter table public.app_secret enable row level security; -- no policies = nobody can read it
revoke all on public.app_secret from anon, authenticated;
insert into public.app_secret (id, password) values (1, 'CHANGE_ME') on conflict (id) do nothing;

-- ---------- notes ----------
create table if not exists public.entries (
  id         bigint generated always as identity primary key,
  -- signed calendar year: 1977 = CE, -500 = 500 BCE (no year 0), -298000 = 298,000 BCE (~300,000 years ago)
  year       bigint not null check (year between -13800000000 and 3000 and year <> 0),
  body       text not null,
  created_at timestamptz not null default now()
);

-- photos: paths inside the "photos" storage bucket (at most 6 per note)
alter table public.entries
  add column if not exists images text[] not null default '{}' check (cardinality(images) <= 6);

-- a note needs text or at least one photo
alter table public.entries drop constraint if exists entries_body_check;
alter table public.entries drop constraint if exists entries_has_content;
alter table public.entries add constraint entries_has_content
  check (char_length(body) <= 5000 and (char_length(body) > 0 or cardinality(images) > 0));

create index if not exists entries_year_idx on public.entries (year, created_at desc);

-- Anyone can read. Nobody can write directly.
alter table public.entries enable row level security;

drop policy if exists "anyone can read entries" on public.entries;
create policy "anyone can read entries" on public.entries for select to anon using (true);

grant select on public.entries to anon;
revoke insert, update, delete on public.entries from anon, authenticated;
-- the add-entry Edge Function writes notes as service_role (not granted automatically on this project)
grant select, insert on public.entries to service_role;

-- Which years have entries (lets the wheel's random roll land on a year with notes).
create or replace view public.entry_years as
  select distinct year from public.entries;
alter view public.entry_years set (security_invoker = true); -- follow the table's read rules
grant select on public.entry_years to anon;

-- ---------- password check ----------
-- Only the server side (the add-entry Edge Function) may call this directly.
create or replace function public.check_password(p_password text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.app_secret where id = 1 and password = p_password);
$$;

revoke all on function public.check_password(text) from public, anon, authenticated;
grant execute on function public.check_password(text) to service_role;

-- ---------- adding a text-only note ----------
create or replace function public.add_entry(p_year bigint, p_body text, p_password text)
returns public.entries
language plpgsql
security definer
set search_path = public
as $$
declare
  new_row public.entries;
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;

  insert into public.entries (year, body)
  values (p_year, trim(p_body))
  returning * into new_row;

  return new_row;
end;
$$;

revoke all on function public.add_entry(bigint, text, text) from public;
grant execute on function public.add_entry(bigint, text, text) to anon;

-- ---------- editing a note's text ----------
create or replace function public.update_entry(p_id bigint, p_body text, p_password text)
returns public.entries
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.entries;
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;

  update public.entries set body = trim(p_body) where id = p_id returning * into updated;
  if not found then
    raise exception 'not_found';
  end if;

  return updated;
end;
$$;

revoke all on function public.update_entry(bigint, text, text) from public;
grant execute on function public.update_entry(bigint, text, text) to anon;

-- ---------- photo storage ----------
-- Public bucket: anyone with a photo's link can view it. Uploads only happen through the
-- add-entry Edge Function (after it checks the password), never directly from the browser.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- To delete or edit notes: Supabase dashboard -> Table Editor -> entries (works on a phone).
-- To delete a photo: Storage -> photos.
