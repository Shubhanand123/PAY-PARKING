-- 30 Nov 2026: restoring a backup, and a drill that proves a backup is restorable (without touching live data).
create table if not exists public.parking_restore_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  from_day date not null,
  replaced_version bigint,
  replaced_db jsonb not null          -- the state that was replaced, so a restore can itself be undone
);
alter table public.parking_restore_log enable row level security;

-- Emergency only (run from the Supabase SQL editor): put the backup of p_day back as the live state.
-- The state it replaces is kept in parking_restore_log. History tables and the event log are never touched.
create or replace function public.parking_restore_backup(p_day date) returns text
language plpgsql security definer set search_path = public as $$
declare b record; cur record;
begin
  select * into b from parking_backups where day = p_day;
  if not found then raise exception 'No backup for %', p_day; end if;
  select * into cur from parking_runtime where id = true for update;
  insert into parking_restore_log (from_day, replaced_version, replaced_db) values (p_day, cur.version, cur.db);
  update parking_runtime set db = b.db, version = cur.version + 1 where id = true;
  return format('Restored backup of %s (taken %s). Old state saved in parking_restore_log.', p_day, b.created_at);
end $$;
revoke all on function public.parking_restore_backup(date) from public, anon, authenticated;

-- Drill: checks a backup could be restored, changing nothing.
create or replace function public.parking_restore_drill(p_day date default null)
returns table(check_name text, ok boolean, detail text)
language plpgsql security definer set search_path = public as $$
declare b record; t int; p int; dup int; orphan int; missing int; bad_hist int;
begin
  select * into b from parking_backups where day = coalesce(p_day, (select max(day) from parking_backups));
  check_name := 'backup exists'; ok := found; detail := coalesce(b.day::text || ' taken ' || b.created_at::text, 'none'); return next;
  if b is null then return; end if;
  check_name := 'has all parts'; ok := jsonb_typeof(b.db->'tickets') = 'array' and jsonb_typeof(b.db->'payments') = 'array'
    and jsonb_typeof(b.db->'audit') = 'array' and jsonb_typeof(b.db->'settings') = 'object' and jsonb_typeof(b.db->'tariffs') = 'array';
  detail := 'tickets, payments, audit, settings, tariffs'; return next;
  t := jsonb_array_length(b.db->'tickets'); p := jsonb_array_length(b.db->'payments');
  select count(*) - count(distinct x->>'id') into dup from jsonb_array_elements(b.db->'tickets') x;
  check_name := 'ticket numbers unique'; ok := dup = 0; detail := t || ' tickets, ' || dup || ' duplicates'; return next;
  select count(*) into orphan from jsonb_array_elements(b.db->'payments') x
    where not exists (select 1 from jsonb_array_elements(b.db->'tickets') y where y->>'id' = x->>'ticketId');
  check_name := 'payments belong to tickets'; ok := orphan = 0; detail := p || ' payments, ' || orphan || ' without a ticket'; return next;
  select count(*) into missing from jsonb_array_elements(b.db->'payments') x
    where not exists (select 1 from parking_payment_history h where h.id = x->>'id' and h.amount_paise = (x->>'amountPaise')::bigint);
  check_name := 'payments also in history'; ok := missing = 0; detail := missing || ' missing from parking_payment_history'; return next;
  select count(*) into bad_hist from parking_events_verify();
  check_name := 'event log fingerprints'; ok := bad_hist = 0; detail := case when bad_hist = 0 then 'chain intact' else 'BROKEN' end; return next;
end $$;
revoke all on function public.parking_restore_drill(date) from public, anon, authenticated;
