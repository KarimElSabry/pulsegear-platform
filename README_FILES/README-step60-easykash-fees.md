NOTE: step 62 changes this. The automatic fee now goes on the costs of each ORDER (not a general expense). Install step 62 together with this step. The SQL below is still needed.

STEP 60: EasyKash fees go into your expenses automatically

WHAT IT DOES
- Each time an online payment is confirmed, the site adds one expense line: category "payment_fees", todays date (Cairo), a note with the order code, method and amount.
- It appears with your other operating expenses in Finance and Reports, so profit is already after the fee.
- You can also add or correct "payment_fees" lines by hand in Admin > Analytics > Finance (form 6).

RUN THIS SQL ONCE (Supabase > SQL editor)
  supabase/migrations/20261229_03_payment_fee_expense.sql
Without it the payment still works, but the expense line is not saved.

IF THE BUYER PAYS THE FEES
If you chose in EasyKash that the buyer pays the fees, add in Vercel: EASYKASH_FEE_PAID_BY=customer . Then no expense is added.

HONEST LIMITS
- The fee is an ESTIMATE from your contract rates (percent + fixed pounds + 14% VAT). EasyKash does not send the real fee. Once a month compare the total with your EasyKash statement; rates are in src/lib/easykash-fees.ts.
- Not counted: bank instalment interest (7% / 13% / 19%), the 15/50 EGP payout transfer fee, refunds. Add those by hand.
