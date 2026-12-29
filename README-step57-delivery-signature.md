# Step 57: signed delivery receipt

The customer signs on your website that they received the order. You keep the record (the EasyKash contract asks for 18 months).

## Install
1. Copy the files of this folder over your project (same paths).
2. Supabase > SQL Editor > run `supabase/migrations/20261229_01_delivery_confirmations.sql` (safe to run twice, also if you ran an earlier version).
3. Commit and push.

## Use
1. Admin > Orders > set the order to **Delivered** (or Completed) > Save.
2. The green message ends with `Link for the customer to sign for the delivery: https://…/confirm-delivery/…`. Send that link on WhatsApp or Instagram. If "Email the customer" is ticked, the email has the same link as a button.
3. The customer sees the items of the order, types their full name, signs with a finger, ticks "I confirm that I received the item(s)…" and presses the button.
4. You get a Telegram message. The order log shows "Receipt confirmed". **Admin > ✍️ Receipts** shows the name, date, network address and the signature picture.

## Good to know
- The first signature is final: signing again changes nothing.
- Never delete rows from the table `delivery_confirmations`.
- This is a simple electronic signature (name + drawn signature + time + network address). It is good evidence, but it is not a certified e-signature under Egyptian law. Keep the J&T delivery receipt too.
