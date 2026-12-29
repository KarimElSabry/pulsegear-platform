-- Step 60: a new expense category "payment_fees" (what the payment gateway keeps from online payments).
-- The category list of operating_expenses is a fixed list in the database, so the new name must be allowed here. Safe to run twice.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.operating_expenses'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%category%'
  loop
    execute format('alter table public.operating_expenses drop constraint %I', c.conname);
  end loop;
  alter table public.operating_expenses add constraint operating_expenses_category_check check (category in
    ('rent','salaries','software','tools','accounting','transport','other','tax','interest','payment_fees'));
end $$;
