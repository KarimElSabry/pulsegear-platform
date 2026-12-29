STEP 62: EasyKash fees in the product forms and on each order

WHAT IT DOES
1. Add product and Manage products (edit): under the price there is a line "Online payment fees for X EGP". Open it to see, for each payment method:
   what EasyKash keeps, what you receive, and the price to ask if you want to still receive X.
   It is not shown for client listings (they are never paid online).
2. When a customer pays online, the site saves the METHOD they used (you also get it in Telegram) and the estimated fee.
3. When that order becomes a sale (you finish the deal), the fee is added by itself to the costs of that order as "Payment processing fee".
   You see it in Admin > Analytics > Sales performance and in the reports. An order with 2 items splits the fee by price.

THIS REPLACES PART OF STEP 60
The fee is no longer added as a general expense on the payment day (it would be counted twice). It now sits on the order.
The category "payment_fees" from step 60 stays for lines you type by hand: instalment interest, payout transfer fees.
No new SQL in this step.

HONEST LIMITS
- The shop still shows ONE price per product for every payment method. If you want the BUYER to pay the fee of the method they pick,
  choose "fees on the buyer" in the EasyKash settings and set EASYKASH_FEE_PAID_BY=customer in Vercel.
- Fees are estimates from your contract. If you already typed a payment fee on an order by hand, the site does not add a second one.
- A paid order that is later cancelled never becomes a sale, so its fee is not recorded. Add it by hand if EasyKash does not return it.
