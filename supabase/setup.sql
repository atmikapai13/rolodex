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

-- a span: the note belongs to `year` and runs until end_year ("1929-1933, Great Depression"); optional
alter table public.entries add column if not exists end_year bigint;
alter table public.entries drop constraint if exists entries_end_year_check;
alter table public.entries add constraint entries_end_year_check
  check (end_year is null or (end_year between -13800000000 and 3000 and end_year <> 0 and end_year > year));

-- countries the note is about, as the map's names ("France", "United States of America"); filled by the
-- site when you add or edit a note. You can also edit it by hand in the Table Editor (e.g. {France,Algeria}).
alter table public.entries add column if not exists countries text[] not null default '{}';

create index if not exists entries_year_idx on public.entries (year, created_at desc);

-- Anyone can read. Nobody can write directly.
alter table public.entries enable row level security;

drop policy if exists "anyone can read entries" on public.entries;
create policy "anyone can read entries" on public.entries for select to anon using (true);

grant select on public.entries to anon;
revoke insert, update, delete on public.entries from anon, authenticated;
-- the add-entry and update-entry Edge Functions write notes as service_role (not granted automatically on this project)
grant select, insert, update on public.entries to service_role;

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
drop function if exists public.add_entry(bigint, text, text); -- replaced by newer versions
drop function if exists public.add_entry(bigint, text, text, bigint);
drop function if exists public.add_entry(bigint, text, text, bigint, text[]);
create or replace function public.add_entry(
  p_year bigint, p_body text, p_password text, p_end_year bigint default null, p_countries text[] default '{}',
  p_created_at timestamptz default null -- when it was written, if it was written offline
)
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

  insert into public.entries (year, body, end_year, countries, created_at)
  values (p_year, trim(p_body), p_end_year, coalesce(p_countries, '{}'), least(coalesce(p_created_at, now()), now()))
  returning * into new_row;

  return new_row;
end;
$$;

revoke all on function public.add_entry(bigint, text, text, bigint, text[], timestamptz) from public;
grant execute on function public.add_entry(bigint, text, text, bigint, text[], timestamptz) to anon;

-- ---------- editing a note's text ----------
drop function if exists public.update_entry(bigint, text, text);
create or replace function public.update_entry(p_id bigint, p_body text, p_password text, p_countries text[] default null)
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

  update public.entries
    set body = trim(p_body), countries = coalesce(p_countries, countries) -- null = leave as it is
    where id = p_id returning * into updated;
  if not found then
    raise exception 'not_found';
  end if;

  return updated;
end;
$$;

revoke all on function public.update_entry(bigint, text, text, text[]) from public;
grant execute on function public.update_entry(bigint, text, text, text[]) to anon;

-- ---------- vocabulary morphemes ----------
create table if not exists public.morphemes (
  id         bigint generated always as identity primary key,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- Anyone can read. Nobody can write directly.
alter table public.morphemes enable row level security;
drop policy if exists "anyone can read morphemes" on public.morphemes;
create policy "anyone can read morphemes" on public.morphemes for select to anon using (true);
grant select on public.morphemes to anon;
revoke insert, update, delete on public.morphemes from anon, authenticated;

-- dictionary details (definitions, pronunciation, origin...), filled in by the site's lookup
alter table public.morphemes add column if not exists details jsonb;
-- the synonym or few words shown after a morpheme ("umbrage: offense"). Filled from the dictionary; reword it in
-- the Table Editor if you like. Changing the morpheme on the site clears it.
alter table public.morphemes add column if not exists summary text;
-- where you learned it: a note or a link (optional)
alter table public.morphemes add column if not exists source text;
-- marked as slang (the urban dictionary kind)
alter table public.morphemes add column if not exists slang boolean not null default false;
-- starred as a favourite
alter table public.morphemes add column if not exists starred boolean not null default false;
-- how many times you've looked it up (adding it is the first), and when you last did
alter table public.morphemes add column if not exists lookups int not null default 1;
alter table public.morphemes add column if not exists looked_at timestamptz;

-- p_id null adds a morpheme; otherwise changes it, and an empty p_body deletes it
create or replace function public.save_morpheme(p_id bigint, p_body text, p_password text)
returns public.morphemes
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.morphemes;
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;

  if p_id is null then
    insert into public.morphemes (body) values (trim(p_body)) returning * into saved;
  elsif trim(p_body) = '' then
    delete from public.morphemes where id = p_id returning * into saved;
  else
    update public.morphemes
      set body = trim(p_body), summary = case when body = trim(p_body) then summary end
      where id = p_id returning * into saved;
  end if;

  return saved;
end;
$$;

revoke all on function public.save_morpheme(bigint, text, text) from public;
grant execute on function public.save_morpheme(bigint, text, text) to anon;

create or replace function public.save_morpheme_details(p_id bigint, p_details jsonb, p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;
  if pg_column_size(p_details) > 50000 then
    raise exception 'too_long';
  end if;

  -- a summary reworded by hand is kept; one the dictionary made is replaced
  update public.morphemes
    set details = p_details,
        summary = case
          when summary is null or summary = details ->> 'summary' then p_details ->> 'summary'
          else summary
        end
    where id = p_id;
end;
$$;

revoke all on function public.save_morpheme_details(bigint, jsonb, text) from public;
grant execute on function public.save_morpheme_details(bigint, jsonb, text) to anon;

-- your own words for the grey text beside a morpheme; null goes back to the dictionary's
create or replace function public.save_morpheme_summary(p_id bigint, p_summary text, p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;
  if char_length(p_summary) > 2000 then
    raise exception 'too_long';
  end if;

  update public.morphemes
    set summary = coalesce(nullif(trim(p_summary), ''), details ->> 'summary')
    where id = p_id;
end;
$$;

revoke all on function public.save_morpheme_summary(bigint, text, text) from public;
grant execute on function public.save_morpheme_summary(bigint, text, text) to anon;

create or replace function public.save_morpheme_source(p_id bigint, p_source text, p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;
  if char_length(p_source) > 2000 then
    raise exception 'too_long';
  end if;

  update public.morphemes set source = nullif(trim(p_source), '') where id = p_id;
end;
$$;

revoke all on function public.save_morpheme_source(bigint, text, text) from public;
grant execute on function public.save_morpheme_source(bigint, text, text) to anon;

create or replace function public.save_morpheme_slang(p_id bigint, p_slang boolean, p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;

  update public.morphemes set slang = coalesce(p_slang, false) where id = p_id;
end;
$$;

revoke all on function public.save_morpheme_slang(bigint, boolean, text) from public;
grant execute on function public.save_morpheme_slang(bigint, boolean, text) to anon;

create or replace function public.save_morpheme_starred(p_id bigint, p_starred boolean, p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;

  update public.morphemes set starred = coalesce(p_starred, false) where id = p_id;
end;
$$;

revoke all on function public.save_morpheme_starred(bigint, boolean, text) from public;
grant execute on function public.save_morpheme_starred(bigint, boolean, text) to anon;

create or replace function public.save_morpheme_lookup(p_id bigint, p_password text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;

  update public.morphemes set lookups = lookups + 1, looked_at = now() where id = p_id;
end;
$$;

revoke all on function public.save_morpheme_lookup(bigint, text) from public;
grant execute on function public.save_morpheme_lookup(bigint, text) to anon;

-- For the iPhone shortcut: add a word in one request. One you already have counts as another look-up
-- instead. Returns the line the shortcut shows.
create or replace function public.add_morpheme(p_word text, p_password text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  word text;
  found_id bigint;
begin
  if public.check_password(p_password) is not true then
    raise exception 'wrong_password';
  end if;

  -- a selection often brings spaces, quotes or a full stop with it
  word := btrim(regexp_replace(coalesce(p_word, ''), '\s+', ' ', 'g'), ' .,;:!?"()[]“”‘’''');
  -- a whole sentence or page left on the clipboard isn't a word
  if word = '' or char_length(word) > 80 or array_length(string_to_array(word, ' '), 1) > 8 then
    return 'Not saved: select or copy a word or short phrase';
  end if;
  -- "Curlicue" from the start of a sentence is saved as "curlicue"; "NASA" and "New York" stay
  if substr(word, 2) = lower(substr(word, 2)) then
    word := lower(word);
  end if;

  -- the word is what comes before any note of your own ("word: meaning")
  select id into found_id from public.morphemes
    where lower(btrim((regexp_split_to_array(body, '\s*[:—–]|\s-\s|\n'))[1])) = lower(word)
    order by id limit 1;

  if found_id is null then
    insert into public.morphemes (body) values (word);
    return 'Added ' || word;
  end if;
  update public.morphemes set lookups = lookups + 1, looked_at = now() where id = found_id;
  return 'Looked up again: ' || word;
end;
$$;

revoke all on function public.add_morpheme(text, text) from public;
grant execute on function public.add_morpheme(text, text) to anon;

-- ---------- phrases ----------
create table if not exists public.phrases (
  id         bigint generated always as identity primary key,
  body       text not null,
  created_at timestamptz not null default now() -- the day it was written down, shown above it
);
alter table public.phrases drop constraint if exists phrases_body_check;
alter table public.phrases add constraint phrases_body_check check (char_length(body) between 1 and 20000);

-- Private: nobody can read or write the table directly, only through the functions below, with the password.
alter table public.phrases enable row level security;
drop policy if exists "anyone can read phrases" on public.phrases;
revoke all on public.phrases from anon, authenticated;

create or replace function public.list_phrases(p_password text)
returns setof public.phrases
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.check_password(p_password) is not true then
    raise exception 'wrong_password';
  end if;
  return query select * from public.phrases;
end;
$$;

revoke all on function public.list_phrases(text) from public;
grant execute on function public.list_phrases(text) to anon;

-- p_id null adds a phrase; otherwise changes it (its date stays), and an empty p_body deletes it
drop function if exists public.save_phrase(bigint, text, text); -- replaced by a newer version
create or replace function public.save_phrase(
  p_id bigint, p_body text, p_password text,
  p_created_at timestamptz default null -- when it was written, if it was written offline
)
returns public.phrases
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.phrases;
begin
  if not public.check_password(p_password) then
    raise exception 'wrong_password';
  end if;

  if p_id is null then
    insert into public.phrases (body, created_at)
      values (trim(p_body), least(coalesce(p_created_at, now()), now())) returning * into saved;
  elsif trim(p_body) = '' then
    delete from public.phrases where id = p_id returning * into saved;
  else
    update public.phrases set body = trim(p_body) where id = p_id returning * into saved;
    if not found then
      raise exception 'not_found';
    end if;
  end if;

  return saved;
end;
$$;

revoke all on function public.save_phrase(bigint, text, text, timestamptz) from public;
grant execute on function public.save_phrase(bigint, text, text, timestamptz) to anon;

-- For the iPhone shortcut: add a note in one request. Returns the line the shortcut shows.
create or replace function public.add_phrase(p_body text, p_password text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  note text := btrim(coalesce(p_body, ''), E' \t\r\n');
begin
  if public.check_password(p_password) is not true then
    raise exception 'wrong_password';
  end if;
  if note = '' or char_length(note) > 20000 then
    return 'Not saved: copy some text first (up to 20,000 characters)';
  end if;
  insert into public.phrases (body) values (note);
  return 'Saved to notes';
end;
$$;

revoke all on function public.add_phrase(text, text) from public;
grant execute on function public.add_phrase(text, text) to anon;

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
