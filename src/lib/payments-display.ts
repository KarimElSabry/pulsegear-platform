// src/lib/payments-display.ts
// What the site SHOWS about online payment (footer strip, FAQ). Safe for client and server code.
// One switch: set NEXT_PUBLIC_EASYKASH=on in Vercel once a real test payment worked. Until then the site says "coming soon" and shows no strip.

export const EASYKASH_LIVE = process.env.NEXT_PUBLIC_EASYKASH === 'on'

/** Only list methods that are switched on in your EasyKash dashboard: delete the others here. */
export const PAYMENT_METHODS = ['Visa', 'Mastercard', 'Meeza', 'Apple Pay', 'Mobile wallets', 'Fawry', 'Aman', 'valU', 'NBE instalments', 'Contact', 'Souhoola', 'TRU', 'Klivvr'] as const
