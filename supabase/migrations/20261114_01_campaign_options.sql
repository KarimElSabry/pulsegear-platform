-- Step 28: a campaign discount can apply to only some options (colors / sizes) of a product.
-- variant_ids = the options (product_variants.id) that get the discount. Empty / null = every option (as before).
-- Safe to run twice.

alter table public.promotion_products add column if not exists variant_ids bigint[];
