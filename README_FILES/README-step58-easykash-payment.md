# Step 58: pay in full online with EasyKash

Two ways to pay now:
1. As before: 50% deposit by InstaPay or bank transfer (receipt upload), the rest in cash on delivery.
2. NEW: the full amount online through EasyKash (card, wallet, Fawry or Aman, instalments).

The customer's cart is saved as their order (held 24 hours, as before). **You approve the order first** (Admin > Checkouts > Approve = availability confirmed). Only then the "Pay online" button appears on the customer's order page, and they get an email with the link.

## Install
1. Copy the files of this folder over your project (same paths).
2. Supabase > SQL Editor > run `supabase/migrations/20261229_02_online_payments.sql`.
3. EasyKash dashboard > Settings > Integration Settings:
   - Callback URL: `https://YOUR-SITE/api/easykash/callback`  (open it in a browser first: it must show `{"result":"ok"}`)
   - Choose the payment options, Save. Copy the **API key** and the **HMAC Secret Key**.
   - Answer the fees and VAT questions (who pays them), Submit.
4. Vercel > Settings > Environment Variables, then Redeploy:
   - `EASYKASH_API_KEY` = the API key
   - `EASYKASH_HMAC_SECRET` = the HMAC secret key
   Never put these two in chat, code or screenshots.
5. When the .com domain arrives: change the Callback URL in EasyKash to the new address.

## Test with a small real order
1. Place an order on the site, approve it in Admin > Checkouts.
2. Open the order page (the link in the email) > "Pay … online" > pay on the EasyKash page.
3. You come back to the order page: "Paid in full online". Telegram: "💳 Paid in full online". Admin > Orders: every item is "Deposit paid", deposit = full price, remaining = 0, and the customer's tracker says nothing is due on delivery.

## Safety rules built in
- A payment is accepted only with EasyKash's signature (or when our own question to EasyKash says PAID).
- Less money than the order total is never accepted (you get a Telegram warning).
- A payment is counted once. A second payment for the same order, or money for a cancelled order, sends you a 🚨 Telegram message to refund.
- The customer is only ever sent to an easykash.net page.

## Not built
- Refunds are done by you in the EasyKash dashboard.
- The 50% deposit cannot be paid through EasyKash (your choice: online means in full).
