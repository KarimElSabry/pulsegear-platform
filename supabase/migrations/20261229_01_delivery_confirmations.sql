-- Signed proof that a customer received an order (the payment gateway contract asks to keep this for 18 months).
-- One row per order. The customer opens a private link, sees the items, types their name, signs on the screen and confirms.
-- Safe to run twice (also when an earlier version of this file was already run).
-- No link to the deals table on purpose: the proof stays even if an order row is deleted later.
create table if not exists public.delivery_confirmations (
  id              bigint generated always as identity primary key,
  order_ref       text not null unique,          -- the order code the customer knows (or the order id when there is no code)
  deal_ids        uuid[] not null default '{}',
  token           text not null unique,          -- the secret part of the link
  created_at      timestamptz not null default now(),
  confirmed_at    timestamptz,
  confirmed_ip    text,
  confirmed_agent text
);
alter table public.delivery_confirmations add column if not exists items         text;  -- what was ordered, as shown to the customer when signing
alter table public.delivery_confirmations add column if not exists signed_name   text;
alter table public.delivery_confirmations add column if not exists signature_png text;  -- the drawn signature (a small picture, kept as text)
alter table public.delivery_confirmations add column if not exists consent_text  text;  -- the exact sentence the customer agreed to
alter table public.delivery_confirmations enable row level security; -- no policies: only the server can read or write
