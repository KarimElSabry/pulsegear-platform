-- Remembers the euro rate day by day, so Admin > Pricing can compare this week with last week by itself.
-- Safe to run more than once. Nothing else changes.

create table if not exists public.eur_rate_history (
  day date primary key,
  rate numeric not null check (rate > 0),
  source text,
  created_at timestamptz not null default now()
);

-- server only: no policies, so the browser cannot read or write it
alter table public.eur_rate_history enable row level security;
