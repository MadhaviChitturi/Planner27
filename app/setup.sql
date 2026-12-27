-- The app's database. Paste all of this into Supabase > SQL Editor and press Run.
-- Safe to run again after a change: it never deletes anyone's entries.

create schema if not exists private;            -- not reachable from the internet
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- ---------- planners: one row per entry, each owned by one person ----------
create table if not exists public.docs(
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null check (id ~ '^[a-z]+(-[A-Za-z0-9_-]{1,60})?$'),
  body jsonb not null check (jsonb_typeof(body) = 'object' and pg_column_size(body) < 200000),
  updated timestamptz not null default now(),
  primary key (user_id, id)
);

create or replace function private.merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; o jsonb := case when jsonb_typeof(a) = 'object' then a else '{}'::jsonb end;
begin
  if jsonb_typeof(b) is distinct from 'object' then return b; end if;
  for k, v in select * from jsonb_each(b) loop
    o := jsonb_set(o, array[k], private.merge(o -> k, v), true);
  end loop;
  return o;
end $$;

create or replace function private.docs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated := now();
  if tg_op = 'INSERT'
     and not exists (select 1 from public.docs d where d.user_id = new.user_id and d.id = new.id)
     and (select count(*) from public.docs d where d.user_id = new.user_id) >= 20000 then
    raise exception 'planner_full';
  end if;
  return new;
end $$;
drop trigger if exists docs_guard on public.docs;
create trigger docs_guard before insert or update on public.docs for each row execute function private.docs_guard();

create or replace function public.save_doc(p_id text, p_patch jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.docs as d (user_id, id, body) values (auth.uid(), p_id, p_patch)
  on conflict (user_id, id) do update set body = private.merge(d.body, excluded.body);
$$;

-- ---------- the friend test ----------
-- The guest list: only these Google addresses can make an account.
create table if not exists private.testers(email text primary key, added timestamptz not null default now());

-- Gmail ignores dots and capitals, so A.Friend@gmail.com and afriend@gmail.com are the same person.
create or replace function private.same_email(e text) returns text
language sql immutable set search_path = '' as $$
  select case when lower(trim(e)) ~ '@(gmail|googlemail)[.]com$'
    then replace(split_part(lower(trim(e)), '@', 1), '.', '') || '@gmail.com'
    else lower(trim(e)) end;
$$;

create table if not exists public.visits(       -- which days someone opened the app, never what they wrote
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
create or replace function public.open_day(p_day date) returns void
language sql security invoker set search_path = '' as $$
  insert into public.visits (user_id, day)
  select auth.uid(), p_day where p_day between current_date - 1 and current_date + 1
  on conflict do nothing;
$$;

create table if not exists public.feedback(
  n bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  at timestamptz not null default now()
);

-- No account is created for anyone else, however the request is made.
create or replace function private.on_list() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.raw_app_meta_data ->> 'provider' = 'email'      -- Google proves who owns an address; a typed one proves nothing
     or not exists (select 1 from private.testers t where private.same_email(t.email) = private.same_email(new.email)) then
    raise exception 'not_on_list';
  end if;
  return new;
end $$;
drop trigger if exists on_list on auth.users;
create trigger on_list before insert on auth.users for each row execute function private.on_list();

-- ---------- photos: a private folder per person ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.photo_room() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 100 from storage.objects where bucket_id = 'photos' and name like auth.uid()::text || '/%';
$$;

create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'photos' and name like auth.uid()::text || '/%') then
    raise exception 'photos_left';              -- the app removes the files first, so none are orphaned
  end if;
  delete from auth.users where id = auth.uid(); -- entries, visits and feedback go with it
end $$;

-- ---------- who may do what ----------
alter table public.docs enable row level security;
alter table public.visits enable row level security;
alter table public.feedback enable row level security;
alter table private.testers enable row level security;

revoke all on public.docs, public.visits, public.feedback from public, anon, authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select, insert on public.visits to authenticated;
grant insert (body) on public.feedback to authenticated;

drop policy if exists "read own" on public.docs;
drop policy if exists "add own" on public.docs;
drop policy if exists "change own" on public.docs;
drop policy if exists "remove own" on public.docs;
create policy "read own" on public.docs for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own" on public.docs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own" on public.docs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "remove own" on public.docs for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "read own visits" on public.visits;
drop policy if exists "add own visits" on public.visits;
create policy "read own visits" on public.visits for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own visits" on public.visits for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "send feedback" on public.feedback;
create policy "send feedback" on public.feedback for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "climb: see own photos" on storage.objects;
drop policy if exists "climb: add own photos" on storage.objects;
drop policy if exists "climb: remove own photos" on storage.objects;
create policy "climb: see own photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "climb: add own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and private.photo_room());
create policy "climb: remove own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Only you can run this, in the SQL Editor: select * from private.test_report();
create or replace function private.test_report()
returns table (email text, joined date, days_opened bigint, last_opened date, after_two_weeks text)
language sql stable set search_path = '' as $$
  select u.email::text, u.created_at::date, count(v.day), max(v.day),
    case when max(v.day) >= u.created_at::date + 14 then 'still opening it'
         when current_date < u.created_at::date + 14 then 'too early to say'
         else 'stopped' end
  from auth.users u left join public.visits v on v.user_id = u.id
  group by u.id, u.email, u.created_at order by 2, 1;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.merge(jsonb, jsonb), private.photo_room() to authenticated;
revoke execute on function public.save_doc(text, jsonb), public.open_day(date), public.delete_me() from public, anon, authenticated;
grant execute on function public.save_doc(text, jsonb), public.open_day(date), public.delete_me() to authenticated;

select 'Database is ready' as result, (select count(*) from private.testers) as people_on_the_guest_list;
