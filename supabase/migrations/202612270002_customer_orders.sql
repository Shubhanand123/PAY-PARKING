-- Website payments for passes and bookings (27 Dec 2026). One row per Razorpay order, written before the customer pays,
-- so money that arrives later (closed browser, slow bank) still finds what it was for. Rules: src/passes.ts.
-- Only the server (service role) reads or writes it. Deleting a sign-in keeps the payment record without the person.
create table if not exists public.customer_orders (
  order_id text primary key check (order_id ~ '^order_[A-Za-z0-9]+$'),
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('pass', 'booking')),
  details jsonb not null,
  amount_paise integer not null check (amount_paise >= 100),
  status text not null default 'open' check (status in ('open', 'paid')),
  payment_id text,
  created_at timestamptz not null default now()
);
create index if not exists customer_orders_open on public.customer_orders (created_at) where status = 'open';
create index if not exists customer_orders_user on public.customer_orders (user_id);
alter table public.customer_orders enable row level security;
revoke all on public.customer_orders from public, anon, authenticated;
grant select, insert, update, delete on public.customer_orders to service_role;
