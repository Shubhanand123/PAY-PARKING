-- Customer website (27 Dec 2026): the vehicles and saved receipts of people who sign in with Google or Apple.
-- Only the server (service role) reads or writes these tables. Rules: src/customer/account.ts.
--  * customer_cars.state: 'typed' (number typed in, for bookings and passes; opens no receipts),
--    'mine' (a slip of this vehicle was scanned and the person said yes), 'not_mine' (the person said no: do not ask again).
--  * since: for 'mine', visits from this moment on belong to the account.
-- Deleting the sign-in deletes both.
-- NOT applied to the live project yet: apply after the owner says "go live".
create table if not exists public.customer_cars (
  user_id uuid not null references auth.users (id) on delete cascade,
  plate text not null check (plate ~ '^[A-Z0-9]{4,20}$'),
  category text not null,
  state text not null check (state in ('typed', 'mine', 'not_mine')),
  since timestamptz not null default now(),
  primary key (user_id, plate)
);
create table if not exists public.customer_receipts (
  user_id uuid not null references auth.users (id) on delete cascade,
  token text not null check (token ~ '^[a-f0-9]{32}$'),
  saved_at timestamptz not null default now(),
  primary key (user_id, token)
);
create index if not exists parking_ticket_history_token on public.parking_ticket_history (token);
alter table public.customer_cars enable row level security;
alter table public.customer_receipts enable row level security;
revoke all on public.customer_cars, public.customer_receipts from public, anon, authenticated;
grant select, insert, update, delete on public.customer_cars, public.customer_receipts to service_role;
