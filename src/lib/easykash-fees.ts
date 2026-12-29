// src/lib/easykash-fees.ts
// What EasyKash keeps from each payment, ESTIMATED from the rates in your signed contract (percent + fixed pounds, plus 14% VAT on the fee).
// EasyKash does not tell us the fee in its confirmation, so compare the monthly total with your EasyKash statement and fix the rates here if they differ.
// Not included: the extra bank-instalment interest in the contract (7% / 13% / 19% for 6 / 12 / 18 months). The confirmation does not say which plan was used.

// 14% VAT on the fee. In EasyKash you can put this VAT on the buyer; then set NEXT_PUBLIC_EASYKASH_VAT_ON_BUYER=yes in Vercel and it is not counted as your cost.
export const VAT_ON_BUYER = (process.env.NEXT_PUBLIC_EASYKASH_VAT_ON_BUYER ?? "").trim().toLowerCase() === "yes"
const VAT = VAT_ON_BUYER ? 0 : 0.14
// first match wins; the names are how EasyKash calls the method in its confirmation
const RATES: { match: RegExp; percent: number; fixed: number }[] = [
  { match: /apple/i, percent: 3.5, fixed: 5 },
  { match: /install|qassat|nbe|misr|takseet/i, percent: 3.5, fixed: 5 },
  { match: /souhoola|sohoula|tru|klivvr|forsa/i, percent: 6, fixed: 0 },
  { match: /valu|aman|contact/i, percent: 5, fixed: 0 },
  { match: /wallet|fawry/i, percent: 2.5, fixed: 0 },
  { match: /card|meeza/i, percent: 2.5, fixed: 5 },
]
const UNKNOWN = { percent: 2.5, fixed: 5 } // a method we do not know is counted like a bank card

/** For the price helper in the admin: one line per fee group, with a method name that falls in that group. */
export const FEE_GROUPS: { label: string; sample: string }[] = [
  { label: 'Mobile wallet, Fawry', sample: 'wallet' },
  { label: 'Bank card, Meeza', sample: 'card' },
  { label: 'Apple Pay, bank instalments', sample: 'apple' },
  { label: 'valU, Aman, Contact', sample: 'valu' },
  { label: 'Souhoola, TRU, Klivvr, Forsa', sample: 'souhoola' },
]

/** The price to ask so that, after the fee of this method, you still receive `net`. Rounded up to a whole pound. */
export function priceToReceive(method: string, net: number): number {
  const r = RATES.find((x) => x.match.test(method)) ?? UNKNOWN
  return Math.ceil((net + r.fixed * (1 + VAT)) / (1 - (r.percent / 100) * (1 + VAT)))
}

/** Estimated fee in EGP (2 decimals) for one payment. 0 when the buyer pays the fees (EASYKASH_FEE_PAID_BY=customer in Vercel). */
export function estimateFee(method: string, amountEgp: number, paidBy = process.env.EASYKASH_FEE_PAID_BY ?? ''): number {
  if (paidBy.trim().toLowerCase() === 'customer' || !(amountEgp > 0)) return 0
  const r = RATES.find((x) => x.match.test(method)) ?? UNKNOWN
  return Math.round(((amountEgp * r.percent) / 100 + r.fixed) * (1 + VAT) * 100) / 100
}
