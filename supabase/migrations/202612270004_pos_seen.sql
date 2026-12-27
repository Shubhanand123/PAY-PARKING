-- When a POS last spoke to the server, so online booking knows if a gate may have entries we cannot see (src/spaces.ts).
alter table public.parking_devices add column if not exists last_seen timestamptz;
grant select (last_seen), update (last_seen) on public.parking_devices to service_role;
