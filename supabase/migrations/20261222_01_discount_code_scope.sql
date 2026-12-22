-- Discount codes that only work on some items. Empty (null) = works on every item, exactly like before. Safe to run twice.
alter table public.discount_codes add column if not exists scope_brands text[];
alter table public.discount_codes add column if not exists scope_product_ids bigint[];
