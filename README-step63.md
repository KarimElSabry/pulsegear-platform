STEP 63: payment method logos

WHAT IT DOES
- The footer and the "Pay online" box on the order page show one white chip per payment method: Visa, Mastercard, Meeza, Apple Pay, mobile wallets, Fawry, Aman, valU, bank instalments, Contact, Souhoola, Halan.
- Visa, Mastercard and Apple Pay have their logo (simple one-colour marks from the free Simple Icons set). The others show their NAME until you add a logo file.
- Like the rest of the EasyKash display, this shows only when NEXT_PUBLIC_EASYKASH=on.

TO ADD THE OTHER LOGOS (no code change)
Ask EasyKash for their merchant logo pack and save each file in public/payments with the name listed in public/payments/README.txt
(for example valu.png, fawry.png, meeza.png). The chip picks it up by itself.
Delete from src/lib/payments-display.ts any method you did not switch on in EasyKash.

YOUR EASYKASH SETTINGS (fees on buyer: No, VAT on buyer: Yes)
Add in Vercel:  NEXT_PUBLIC_EASYKASH_VAT_ON_BUYER=yes
Then the fee estimate leaves out the 14% VAT (the buyer pays it), and the order page tells the customer that the amount on the EasyKash page can be slightly higher.
The method list on the site now matches what you ticked in EasyKash (no Halan; TRU and Klivvr added).
