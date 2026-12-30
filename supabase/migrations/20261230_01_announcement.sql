-- The announcement line above the site menu (one row, edited in Admin > Announcement). Safe to run twice.
create table if not exists public.announcement (
  id         int primary key default 1 check (id = 1),
  text_en    text not null default '',
  text_ar    text not null default '',
  active     boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.announcement enable row level security; -- no policies: only the server can read or write
