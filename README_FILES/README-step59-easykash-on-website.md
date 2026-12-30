STEP 59: EasyKash shown on the website (footer + FAQ)

WHAT IT DOES
- Footer: a "payment partner: EasyKash" strip with the payment methods (cards, wallets, Fawry/Aman, instalments).
- FAQ: says you can pay 50% deposit OR the full amount online through EasyKash; new answers for returns (agreed per order), refunds (case by case), signed delivery confirmation and the purchase receipt for new items.
- All of this stays HIDDEN until you set NEXT_PUBLIC_EASYKASH=on in Vercel. Do that only after one real test payment worked (step 58).

AFTER COPYING
1. Logo: ask EasyKash for their official logo file and their OK to use it (your contract asks for this). Save it as public/payments/easykash.png. Until then the footer shows the name "EasyKash" as text.
2. Open src/lib/payments-display.ts and delete any method you did not enable in your EasyKash dashboard.

TEST
- With NEXT_PUBLIC_EASYKASH=on: the footer shows the strip, the FAQ "How do I pay?" shows two options.
- Without it: the site looks as before.
