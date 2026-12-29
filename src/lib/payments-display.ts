// src/lib/payments-display.ts
// What the site SHOWS about online payment (footer strip, FAQ). Safe for client and server code.
// One switch: set NEXT_PUBLIC_EASYKASH=on in Vercel once a real test payment worked. Until then the site says "coming soon" and shows no strip.

export const EASYKASH_LIVE = process.env.NEXT_PUBLIC_EASYKASH === 'on'

/** Only list methods that are switched on in your EasyKash dashboard: delete the others here. */
export const PAYMENT_METHODS = ['Visa', 'Mastercard', 'Meeza', 'Apple Pay', 'Mobile wallets', 'Fawry', 'Aman', 'valU', 'NBE instalments', 'Contact', 'Souhoola', 'TRU', 'Klivvr'] as const

// The same words everywhere a customer reads how to pay. Change them here (and their Arabic in i18n-ar.ts).
export const PAY_HOW = EASYKASH_LIVE
  ? 'On your order page you can pay a 50% deposit by InstaPay or bank transfer and the rest in cash on delivery, or pay the full amount online once we confirm your items are available.'
  : 'On your order page you pay a 50% deposit by InstaPay or bank transfer, and the rest in cash on delivery.'
export const PAY_OWN_ONLY = EASYKASH_LIVE ? 'Online payment is not available for items listed by clients.' : ''

/** The owner's rule, shown before the customer pays. */
export const CHANGE_OF_MIND = 'If you change your mind after we have sourced your item from Europe and before it is delivered to you, we return what you paid minus the shipping costs.'

