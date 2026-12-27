-- Several parking sites (27 Dec 2026). Rules: src/sites.ts. The first site, GA1, stays in parking_runtime, untouched.
-- Every other site has its own row here with the same kind of records, copied to the same permanent history.
begin;
create table if not exists public.parking_site_runtime (
  site text primary key check (site ~ '^GA[2-9]$'),
  db jsonb not null,
  version bigint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.parking_site_runtime enable row level security;
revoke all on public.parking_site_runtime from public, anon, authenticated;
grant select, insert, update on public.parking_site_runtime to service_role;

-- Which site a record in the history belongs to. Everything so far is GA1.
alter table public.parking_events add column if not exists site text not null default 'GA1';
alter table public.parking_ticket_history add column if not exists site text not null default 'GA1';
alter table public.parking_payment_history add column if not exists site text not null default 'GA1';
-- A POS machine belongs to one site.
alter table public.parking_devices add column if not exists site text not null default 'GA1' check (site ~ '^GA[1-9]$');
grant select (site), insert (site) on public.parking_devices to service_role;

-- As in 202611280001, with the site written next to each record, and one copy at a time: two sites may save at the
-- same moment, and each log entry carries the fingerprint of the one before it.
create or replace function public.parking_copy_history(state jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  e jsonb; t jsonb; p jsonb;
  last_hash text;
  h text;
  s text := coalesce(state->'settings'->>'siteCode', 'GA1');
begin
  perform pg_advisory_xact_lock(hashtext('parking_events'));
  select hash into last_hash from parking_events order by seq desc limit 1;
  last_hash := coalesce(last_hash, 'genesis');
  for e in select value from jsonb_array_elements(coalesce(state->'audit', '[]'::jsonb)) loop
    if e->>'id' is null or exists (select 1 from parking_events where event_id = e->>'id') then continue; end if;
    h := encode(digest(last_hash || '|' || (e->>'id') || '|' || coalesce(e->>'at','') || '|' || coalesce(e->>'by','') || '|' ||
                       coalesce(e->>'kind','') || '|' || coalesce(e->>'ticketId','') || '|' || coalesce(e->>'text','') || '|' ||
                       coalesce(e->>'amountPaise',''), 'sha256'), 'hex');
    insert into parking_events (event_id, at, at_ms, actor, kind, ticket_id, text, amount_paise, prev_hash, hash, site)
    values (e->>'id', to_timestamp((e->>'at')::bigint / 1000.0), (e->>'at')::bigint, coalesce(e->>'by',''), coalesce(e->>'kind',''),
            e->>'ticketId', coalesce(e->>'text',''), (e->>'amountPaise')::bigint, last_hash, h, s);
    last_hash := h;
  end loop;

  for t in select value from jsonb_array_elements(coalesce(state->'tickets', '[]'::jsonb)) loop
    insert into parking_ticket_history as x (id, token, plate, category, status, entry_at, entry_gate, entry_by, exit_at, exit_gate, exit_by, total_paise, rev, receipt, data, site)
    values (t->>'id', t->>'token', t->>'plate', t->>'category', t->>'status',
            to_timestamp((t->>'entryAt')::bigint / 1000.0), t->>'entryGate', t->>'entryBy',
            case when t ? 'exitAt' then to_timestamp((t->>'exitAt')::bigint / 1000.0) end, t->>'exitGate', t->>'exitBy',
            (t->>'totalPaise')::bigint, (t->>'rev')::int, t->'receipt', t, s)
    on conflict (id) do update set
      status = excluded.status, plate = excluded.plate, category = excluded.category,
      exit_at = excluded.exit_at, exit_gate = excluded.exit_gate, exit_by = excluded.exit_by,
      total_paise = excluded.total_paise, rev = excluded.rev, receipt = coalesce(excluded.receipt, x.receipt),
      data = excluded.data, updated_at = now()
    where x.rev is distinct from excluded.rev or x.data is distinct from excluded.data;
  end loop;

  for p in select value from jsonb_array_elements(coalesce(state->'payments', '[]'::jsonb)) loop
    insert into parking_payment_history (id, ticket_id, amount_paise, method, kind, receipt_no, provider_payment_id, at, actor, data, site)
    values (p->>'id', p->>'ticketId', (p->>'amountPaise')::bigint, p->>'method', p->>'kind', p->>'receiptNo',
            p->>'providerPaymentId', to_timestamp((p->>'at')::bigint / 1000.0), p->>'by', p, s)
    on conflict (id) do nothing;
  end loop;
end $$;
revoke all on function public.parking_copy_history(jsonb) from public, anon, authenticated;
drop trigger if exists parking_site_runtime_history on public.parking_site_runtime;
create trigger parking_site_runtime_history after insert or update of db on public.parking_site_runtime
  for each row execute function public.parking_runtime_history();

-- The site, other than GA1, with a ticket that contains `part` (a slip's token, or a Razorpay order). Null: none.
create or replace function public.parking_site_of(part jsonb) returns text
language sql stable set search_path = public as $$
  select site from parking_site_runtime where db->'tickets' @> jsonb_build_array(part) order by site limit 1
$$;
revoke all on function public.parking_site_of(jsonb) from public, anon, authenticated;
grant execute on function public.parking_site_of(jsonb) to service_role;

-- Nightly copy of every other site, kept 30 days, and a way to put one back (Supabase SQL editor, emergency only).
create table if not exists public.parking_site_backups (
  day date not null, site text not null, version bigint, db jsonb not null, created_at timestamptz not null default now(),
  primary key (day, site)
);
alter table public.parking_site_backups enable row level security;
revoke all on public.parking_site_backups from public, anon, authenticated;
alter table public.parking_restore_log add column if not exists site text not null default 'GA1';
create or replace function public.parking_restore_site(p_site text, p_day date) returns text
language plpgsql security definer set search_path = public as $$
declare b record; cur record;
begin
  select * into b from parking_site_backups where day = p_day and site = p_site;
  if not found then raise exception 'No backup of % for %', p_site, p_day; end if;
  select * into cur from parking_site_runtime where site = p_site for update;
  insert into parking_restore_log (from_day, replaced_version, replaced_db, site) values (p_day, cur.version, cur.db, p_site);
  update parking_site_runtime set db = b.db, version = cur.version + 1 where site = p_site;
  return format('Restored backup of %s, %s. Old state saved in parking_restore_log.', p_site, p_day);
end $$;
revoke all on function public.parking_restore_site(text, date) from public, anon, authenticated;

-- Keeps the other sites small, with the same rules as parking_trim_live: only finished work, only when it is in the history.
create or replace function public.parking_trim_sites(p_keep_days int default 35) returns text
language plpgsql security definer set search_path = public as $$
declare r record; cutoff_ms bigint; keep_ids text[]; nt jsonb; np jsonb; na jsonb; done text := '';
begin
  if p_keep_days < 20 then raise exception 'Keep at least 20 days (offline records can arrive up to 14 days late).'; end if;
  cutoff_ms := (extract(epoch from now()) * 1000)::bigint - p_keep_days::bigint * 86400000;
  for r in select * from parking_site_runtime s
    where exists (select 1 from parking_site_backups b where b.site = s.site and b.created_at > now() - interval '3 hours') order by s.site for update loop
    select coalesce(array_agg(t->>'id'), '{}') into keep_ids
    from jsonb_array_elements(r.db->'tickets') t
    where t->>'status' not in ('exited', 'cancelled')
       or coalesce((t->>'exitAt')::bigint, (t->>'cancelledAt')::bigint, (t->>'entryAt')::bigint) >= cutoff_ms
       or exists (select 1 from jsonb_array_elements(coalesce(r.db->'complaints', '[]')) c where c->>'ticketId' = t->>'id')
       or exists (select 1 from jsonb_array_elements(coalesce(r.db->'offlineIssues', '[]')) i where i->>'ticketId' = t->>'id' and not coalesce((i->>'resolved')::boolean, false))
       or not exists (select 1 from parking_ticket_history h where h.id = t->>'id' and h.data = t);
    select coalesce(array_agg(distinct p->>'ticketId'), '{}') || keep_ids into keep_ids
    from jsonb_array_elements(r.db->'payments') p
    where not exists (select 1 from parking_payment_history h where h.id = p->>'id' and h.amount_paise = (p->>'amountPaise')::bigint);
    select coalesce(jsonb_agg(t order by ord), '[]') into nt from jsonb_array_elements(r.db->'tickets') with ordinality x(t, ord) where t->>'id' = any(keep_ids);
    select coalesce(jsonb_agg(p order by ord), '[]') into np from jsonb_array_elements(r.db->'payments') with ordinality x(p, ord) where p->>'ticketId' = any(keep_ids);
    select coalesce(jsonb_agg(a order by ord), '[]') into na from jsonb_array_elements(r.db->'audit') with ordinality x(a, ord)
      where (a->>'at')::bigint >= cutoff_ms or not exists (select 1 from parking_events e where e.event_id = a->>'id');
    if nt = r.db->'tickets' and np = r.db->'payments' and na = r.db->'audit' then continue; end if;
    update parking_site_runtime set db = r.db || jsonb_build_object('tickets', nt, 'payments', np, 'audit', na, 'archivedBefore', cutoff_ms), version = r.version + 1 where site = r.site;
    done := done || r.site || ' ';
  end loop;
  return 'trimmed: ' || coalesce(nullif(done, ''), 'nothing');
end $$;
revoke all on function public.parking_trim_sites(int) from public, anon, authenticated;

-- "Items to check" alerts count every site.
create or replace view public.parking_all_states with (security_invoker = true) as
  select 'GA1'::text as site, db from public.parking_runtime union all select site, db from public.parking_site_runtime;
revoke all on public.parking_all_states from public, anon, authenticated;
do $$
declare def text := pg_get_functiondef('public.parking_health_check()'::regprocedure); next text;
begin
  next := replace(def, 'from parking_runtime r, jsonb_array_elements', 'from parking_all_states r, jsonb_array_elements');
  if next = def and position('parking_all_states' in def) = 0 then raise exception 'parking_health_check was not as expected'; end if;
  execute next;
end $$;
commit;

select cron.unschedule(jobid) from cron.job where jobname in ('parking-sites-backup', 'parking-sites-trim');
select cron.schedule('parking-sites-backup', '32 20 * * *', $$
  insert into public.parking_site_backups (day, site, version, db)
  select (now() at time zone 'Asia/Kolkata')::date, site, version, db from public.parking_site_runtime
  on conflict (day, site) do update set version = excluded.version, db = excluded.db, created_at = now();
  delete from public.parking_site_backups where day < (now() at time zone 'Asia/Kolkata')::date - 30;
$$);
select cron.schedule('parking-sites-trim', '50 20 * * *', 'select public.parking_trim_sites(35)');
