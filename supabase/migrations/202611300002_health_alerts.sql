-- 30 Nov 2026: phone alerts through ntfy (free push app). Checks every 5 minutes, from the database itself,
-- so an alert still goes out when the Edge Function is down. Messages carry no customer details.
-- The topic name is the only "password": keep it private. Change it with:
--   update parking_alert_config set topic = 'parker-<new random>' ;
create table if not exists public.parking_alert_config (
  id boolean primary key default true check (id),
  topic text not null,
  enabled boolean not null default true
);
create table if not exists public.parking_alert_state (
  key text primary key,
  active boolean not null default false,
  last_sent timestamptz,
  detail text
);
alter table public.parking_alert_config enable row level security;
alter table public.parking_alert_state enable row level security;

create or replace function public.parking_alert_send(p_title text, p_message text, p_priority int default 4, p_tags text default 'warning')
returns void language plpgsql security definer set search_path = public, extensions as $$
declare c record;
begin
  select * into c from parking_alert_config where id;
  if c is null or not c.enabled then return; end if;
  perform net.http_post(url := 'https://ntfy.sh', headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('topic', c.topic, 'title', p_title, 'message', p_message, 'priority', p_priority, 'tags', jsonb_build_array(p_tags)));
end $$;

-- One problem: alert when it starts, remind every 2 hours while it lasts, and say when it is fixed.
create or replace function public.parking_alert_track(p_key text, p_bad boolean, p_title text, p_message text)
returns void language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from parking_alert_state where key = p_key;
  if p_bad then
    if s is null or not s.active or s.last_sent < now() - interval '2 hours' then
      perform parking_alert_send(p_title, p_message, 5, 'rotating_light');
      insert into parking_alert_state (key, active, last_sent, detail) values (p_key, true, now(), p_message)
        on conflict (key) do update set active = true, last_sent = now(), detail = excluded.detail;
    end if;
  elsif s is not null and s.active then
    perform parking_alert_send('Fixed: ' || p_title, 'Back to normal.', 3, 'white_check_mark');
    update parking_alert_state set active = false, last_sent = now() where key = p_key;
  end if;
end $$;

create or replace function public.parking_health_check() returns void
language plpgsql security definer set search_path = public, net as $$
declare n_recent int; n_ok int; issues int; seen int; drill_bad int; ist timestamp := now() at time zone 'Asia/Kolkata';
  st record; paid bigint; cars int;
begin
  -- 1. Server: the keep-awake ping (every 4 min) must get answers.
  select count(*), count(*) filter (where status_code = 200) into n_recent, n_ok
    from net._http_response where created > now() - interval '12 minutes' and coalesce(content, '') not like '%"topic":%';  -- skip ntfy's own replies
  perform parking_alert_track('server', n_recent >= 2 and n_ok = 0, 'PARKER server not answering',
    'The parking server has not answered for 10+ minutes. Gates switch to offline mode; check Supabase.');

  -- 2. Nightly backup must be fresh.
  perform parking_alert_track('backup', coalesce((select max(created_at) from parking_backups) < now() - interval '26 hours', true),
    'PARKER backup missed', 'Last night''s backup did not run. Check the parking-nightly-backup job in Supabase.');

  -- 3. New things for the Owner to check (paid twice, UPI never confirmed, offline clashes).
  select count(*) into issues from parking_runtime r, jsonb_array_elements(coalesce(r.db->'offlineIssues', '[]')) i
    where coalesce((i->>'resolved')::boolean, false) = false;
  select coalesce((select (detail)::int from parking_alert_state where key = 'issues-count'), 0) into seen;
  if issues > seen then
    perform parking_alert_send('PARKER: ' || issues || ' item(s) to check',
      'Open the Owner dashboard → "Check these" (for example a customer who paid twice, or a UPI payment Razorpay did not confirm).', 4, 'warning');
  end if;
  insert into parking_alert_state (key, detail) values ('issues-count', issues::text) on conflict (key) do update set detail = excluded.detail;

  -- 4. Sunday 10:00 IST: restore drill on the latest backup.
  if extract(dow from ist) = 0 and extract(hour from ist) = 10 and extract(minute from ist) < 5 then
    select count(*) into drill_bad from parking_restore_drill() where not ok;
    perform parking_alert_send(case when drill_bad = 0 then 'PARKER weekly backup check: OK' else 'PARKER weekly backup check FAILED' end,
      case when drill_bad = 0 then 'Latest backup is complete and restorable. Event log intact.' else drill_bad || ' check(s) failed. Run select * from parking_restore_drill() in Supabase.' end,
      case when drill_bad = 0 then 2 else 5 end, case when drill_bad = 0 then 'white_check_mark' else 'rotating_light' end);
  end if;

  -- 5. Daily 21:00 IST: "all fine" note with today's totals, so silence never hides a dead alert system.
  if extract(hour from ist) = 21 and extract(minute from ist) < 5 then
    select count(*) into cars from parking_ticket_history where (entry_at at time zone 'Asia/Kolkata')::date = ist::date and status <> 'cancelled';
    select coalesce(sum(amount_paise), 0) into paid from parking_payment_history where (at at time zone 'Asia/Kolkata')::date = ist::date;
    perform parking_alert_send('PARKER today: ' || cars || ' vehicles, ₹' || (paid / 100),
      'Alerts are working. Open problems: ' || (select count(*) from parking_alert_state where active) || '.', 2, 'parking');
  end if;
end $$;

revoke all on function public.parking_alert_send(text, text, int, text) from public, anon, authenticated;
revoke all on function public.parking_alert_track(text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.parking_health_check() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'parking-health';
select cron.schedule('parking-health', '*/5 * * * *', 'select public.parking_health_check()');
