-- Online payments through the payment gateway EasyKash (pay an approved order in full).
-- One row per payment try. "reference" is what we send to EasyKash and what comes back in their confirmation.
-- Safe to run twice.
create table if not exists public.online_payments (
  id            uuid primary key default gen_random_uuid(),
  checkout_id   uuid not null,                 -- the website order (checkout_orders.id); no hard link, the record stays if the order is deleted
  order_code    text not null,
  reference     text not null unique,
  amount_egp    numeric(12,2) not null check (amount_egp > 0),
  status        text not null default 'created' check (status in ('created', 'paid')),
  method        text,                          -- how the customer paid, as EasyKash names it
  easykash_ref  text,
  paid_amount   numeric(12,2),
  fee_egp       numeric(12,2),                 -- our estimate of the gateway fee (see step 60)
  created_at    timestamptz not null default now(),
  paid_at       timestamptz
);
create index if not exists online_payments_checkout_idx on public.online_payments (checkout_id, created_at desc);
alter table public.online_payments enable row level security; -- no policies: only the server can read or write
