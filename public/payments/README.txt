PAYMENT LOGOS
The footer and the order page show one white chip per payment method (the list is in src/lib/payments-display.ts).
A chip shows a logo when a file with the right name is in this folder, otherwise it shows the name as text.

File name = the method in small letters, spaces become dashes, .svg or .png:
  Visa -> visa.svg (included)        Mastercard -> mastercard.svg (included)     Apple Pay -> apple-pay.svg (included)
  Meeza -> meeza.png                 Mobile wallets -> mobile-wallets.png        Fawry -> fawry.png
  Aman -> aman.png                   valU -> valu.png                            NBE instalments -> nbe-instalments.png
  Contact -> contact.png             Souhoola -> souhoola.png                    TRU -> tru.png   Klivvr -> klivvr.png
Ask EasyKash for their partner logo pack (they have one for merchants) and save the files here with these names. No code change needed.
easykash.png is the EasyKash logo itself.
