-- "Sell your watch through Pulse Gear": listings from clients, their photos, buyer interest, and an audit log.
-- Safe to run more than once. Everything here is PRIVATE (row level security on, no policies): only the server reads or writes it.
-- Nothing about sellers is ever stored in the public products table.

create table if not exists public.seller_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft','submitted','needs_changes','rejected','live','withdrawn','sold','expired')),
  version int not null default 1,

  -- the watch
  brand text, model text, reference_no text,
  serial_number text,                       -- private
  year int, condition text,
  has_box boolean not null default false, has_papers boolean not null default false,
  details jsonb,                            -- the checklist answers (owner, receipt, warranty, included, battery, problems...)
  description text,
  city text, region text,                   -- shown publicly (city and governorate only)
  asking_net_egp numeric,                   -- what the seller wants to receive
  list_price_egp numeric,                   -- the public price, set by the owner

  -- private contact details
  contact_name text, contact_phone text, contact_email text,

  -- consent (what the seller agreed to, and when)
  terms_version text, consented_at timestamptz,

  -- the owner's side
  review_note text,                         -- shown to the seller
  admin_note text,                          -- private
  pending_changes jsonb,                    -- an edit of a live listing, waiting for approval
  product_id bigint unique,                 -- the shop product created when the listing went live

  -- commission: agreed AFTER the listing is live
  commission_pct numeric check (commission_pct is null or (commission_pct >= 5 and commission_pct <= 15)),
  commission_proposed_at timestamptz,
  commission_agreed_at timestamptz,
  commission_agreed_by text,                -- 'seller' or 'admin'

  -- life of the listing
  submitted_at timestamptz, reviewed_at timestamptz, live_at timestamptz,
  last_confirmed_at timestamptz, reminder_sent_at timestamptz,
  introduced_until timestamptz,
  last_interest_email_at timestamptz, last_price_alert_at timestamptz,

  -- the sale
  sold_claimed_at timestamptz, sold_claim_price_egp numeric,
  sold_at timestamptz, sold_price_egp numeric,
  commission_egp numeric, commission_paid_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- safe if you already ran an earlier version of this file
alter table public.seller_listings add column if not exists details jsonb;

create index if not exists seller_listings_user_idx on public.seller_listings (user_id);
create index if not exists seller_listings_status_idx on public.seller_listings (status);
create index if not exists seller_listings_serial_idx on public.seller_listings (lower(serial_number));

create table if not exists public.seller_listing_photos (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.seller_listings(id) on delete cascade,
  kind text not null default 'other' check (kind in ('wear','dial','caseback','side','clasp','box_papers','scratch','other')),
  path text not null,                       -- in the private bucket
  position int not null default 0,
  size_bytes int, sha256 text,
  pending boolean not null default false,   -- added by an edit that is waiting for approval
  public_url text,                          -- set once a copy (without location data) is in the shop; never for the on-wrist proof
  created_at timestamptz not null default now()
);
alter table public.seller_listing_photos drop constraint if exists seller_listing_photos_kind_check;
alter table public.seller_listing_photos add constraint seller_listing_photos_kind_check
  check (kind in ('wear','dial','caseback','side','clasp','box_papers','scratch','other'));
create index if not exists seller_listing_photos_listing_idx on public.seller_listing_photos (listing_id);
create index if not exists seller_listing_photos_hash_idx on public.seller_listing_photos (sha256);

create table if not exists public.seller_listing_events (
  id bigserial primary key,
  listing_id uuid not null references public.seller_listings(id) on delete cascade,
  actor text not null check (actor in ('seller','admin','system','buyer')),
  action text not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists seller_listing_events_listing_idx on public.seller_listing_events (listing_id, created_at desc);

create table if not exists public.seller_interests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.seller_listings(id) on delete cascade,
  buyer_user_id uuid references auth.users(id) on delete set null,
  buyer_name text, buyer_phone text, buyer_email text,
  message text,
  status text not null default 'new' check (status in ('new','introduced','declined','closed')),
  admin_note text,
  introduced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (listing_id, buyer_user_id)
);
create index if not exists seller_interests_listing_idx on public.seller_interests (listing_id);

-- the owner's private notes about a seller, and a block
create table if not exists public.seller_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  admin_note text,
  blocked boolean not null default false,
  blocked_reason text,
  updated_at timestamptz not null default now()
);

alter table public.seller_listings enable row level security;
alter table public.seller_listing_photos enable row level security;
alter table public.seller_listing_events enable row level security;
alter table public.seller_interests enable row level security;
alter table public.seller_profiles enable row level security;

-- private storage for the photos sellers send (never public)
insert into storage.buckets (id, name, public) values ('seller-submissions', 'seller-submissions', false)
on conflict (id) do nothing;
