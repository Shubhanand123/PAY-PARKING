-- 30 Nov 2026: keep the live state row small. Every POS downloads it every 5 s and every save rewrites it, so without
-- this it grows forever (about 20 MB a year at 100 vehicles a day). Nightly, after the backup:
--   * finished tickets (exited / cancelled) older than p_keep_days leave the row, with their payments;
--   * log entries older than p_keep_days leave the row;
-- but ONLY when an identical copy is already in the history tables (parking_ticket_history / parking_payment_history /
-- parking_events), and never a ticket still parked, one with a complaint, or one with an open "check this" item.
-- The app reads older data from the history tables (search, receipts, reports). Nothing is deleted from history.
create table if not exists public.parking_trim_log (
  at timestamptz primary key default now(),
  cutoff timestamptz not null,
  tickets_moved int not null, payments_moved int not null, events_moved int not null,
  bytes_before int not null, bytes_after int not null
);
alter table public.parking_trim_log enable row level security;

create or replace function public.parking_trim_live(p_keep_days int default 35) returns text
language plpgsql security definer set search_path = public as $$
declare r record; cutoff_ms bigint; keep_ids text[]; nt jsonb; np jsonb; na jsonb; before int; after int; mt int; mp int; ma int;
begin
  if p_keep_days < 20 then raise exception 'Keep at least 20 days (offline records can arrive up to 14 days late).'; end if;
  -- Only on a day with a fresh backup of the full state.
  if not exists (select 1 from parking_backups where created_at > now() - interval '3 hours') then
    return 'skipped: no backup in the last 3 hours';
  end if;
  select * into r from parking_runtime where id = true for update;
  cutoff_ms := (extract(epoch from now()) * 1000)::bigint - p_keep_days::bigint * 86400000;
  before := pg_column_size(r.db);

  select coalesce(array_agg(t->>'id'), '{}') into keep_ids
  from jsonb_array_elements(r.db->'tickets') t
  where t->>'status' not in ('exited', 'cancelled')
     or coalesce((t->>'exitAt')::bigint, (t->>'cancelledAt')::bigint, (t->>'entryAt')::bigint) >= cutoff_ms
     or exists (select 1 from jsonb_array_elements(coalesce(r.db->'complaints', '[]')) c where c->>'ticketId' = t->>'id')
     or exists (select 1 from jsonb_array_elements(coalesce(r.db->'offlineIssues', '[]')) i where i->>'ticketId' = t->>'id' and not coalesce((i->>'resolved')::boolean, false))
     or not exists (select 1 from parking_ticket_history h where h.id = t->>'id' and h.data = t);
  -- A ticket leaves only if every payment of it is safely in history too.
  select coalesce(array_agg(distinct p->>'ticketId'), '{}') || keep_ids into keep_ids
  from jsonb_array_elements(r.db->'payments') p
  where not exists (select 1 from parking_payment_history h where h.id = p->>'id' and h.amount_paise = (p->>'amountPaise')::bigint);

  select coalesce(jsonb_agg(t order by ord), '[]') into nt from jsonb_array_elements(r.db->'tickets') with ordinality x(t, ord) where t->>'id' = any(keep_ids);
  select coalesce(jsonb_agg(p order by ord), '[]') into np from jsonb_array_elements(r.db->'payments') with ordinality x(p, ord) where p->>'ticketId' = any(keep_ids);
  select coalesce(jsonb_agg(a order by ord), '[]') into na from jsonb_array_elements(r.db->'audit') with ordinality x(a, ord)
    where (a->>'at')::bigint >= cutoff_ms or not exists (select 1 from parking_events e where e.event_id = a->>'id');

  mt := jsonb_array_length(r.db->'tickets') - jsonb_array_length(nt);
  mp := jsonb_array_length(r.db->'payments') - jsonb_array_length(np);
  ma := jsonb_array_length(r.db->'audit') - jsonb_array_length(na);
  if mt + mp + ma = 0 then return 'nothing older than ' || p_keep_days || ' days'; end if;

  update parking_runtime
     set db = r.db || jsonb_build_object('tickets', nt, 'payments', np, 'audit', na, 'archivedBefore', cutoff_ms),
         version = r.version + 1
   where id = true;
  after := (select pg_column_size(db) from parking_runtime where id = true);
  insert into parking_trim_log values (now(), to_timestamp(cutoff_ms / 1000.0), mt, mp, ma, before, after);
  return format('moved %s tickets, %s payments, %s log entries; %s -> %s bytes', mt, mp, ma, before, after);
end $$;
revoke all on function public.parking_trim_live(int) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'parking-trim-live';
select cron.schedule('parking-trim-live', '45 20 * * *', 'select public.parking_trim_live(35)');  -- 2:15 am IST, after the 2:00 backup
