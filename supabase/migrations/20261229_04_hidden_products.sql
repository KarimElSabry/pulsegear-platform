-- Hidden products: left out of the shop, search and the Instagram agent; their own link still works. Safe to run twice.
alter table public.products add column if not exists hidden boolean not null default false;
