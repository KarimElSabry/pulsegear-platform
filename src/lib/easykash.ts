// src/lib/easykash.ts
// Talking to the payment gateway EasyKash (Direct Payment, hosted page). Docs: https://easykash.gitbook.io/easykash-apis-documentation
//   1. createPayLink  -> EasyKash gives a payment page link; the customer pays there.
//   2. their callback -> EasyKash calls our site when a payment succeeded; signatureValid() proves the call is really theirs.
//   3. inquire        -> we ask EasyKash for the state of a payment (used when the customer comes back before the callback arrived).
// Keys live only in Vercel: EASYKASH_API_KEY and EASYKASH_HMAC_SECRET (both from EasyKash > Settings > Integration Settings).

import { createHmac, timingSafeEqual } from 'node:crypto'

const API = 'https://back.easykash.net/api'
export const easykashKeys = () => ({ apiKey: (process.env.EASYKASH_API_KEY ?? '').trim(), secret: (process.env.EASYKASH_HMAC_SECRET ?? '').trim() })
/** Online payment works only when both keys are set. */
export const easykashReady = () => { const k = easykashKeys(); return !!(k.apiKey && k.secret) }

const SIGNED = ['ProductCode', 'Amount', 'ProductType', 'PaymentMethod', 'status', 'easykashRef', 'customerReference'] as const
export type Callback = Record<(typeof SIGNED)[number] | 'signatureHash', string>

/** Picks the fields we need out of what EasyKash sent. Null when one is missing. */
export function readCallback(raw: Record<string, unknown>): Callback | null {
  const out: Record<string, string> = {}
  for (const k of [...SIGNED, 'signatureHash'] as const) {
    const v = raw[k]
    if (typeof v !== 'string' && typeof v !== 'number') return null
    out[k] = String(v)
  }
  return out as Callback
}

/** EasyKash signs seven fields, joined without a separator, with HMAC-SHA512 and our secret key (hex). */
export function signatureValid(c: Callback, secret: string): boolean {
  if (!secret) return false
  const expected = Buffer.from(createHmac('sha512', secret).update(SIGNED.map((k) => c[k]).join('')).digest('hex'))
  const given = Buffer.from(c.signatureHash.toLowerCase())
  return expected.length === given.length && timingSafeEqual(expected, given)
}

export type PayLinkInput = { amountEgp: number; name: string; email: string; mobile: string; redirectUrl: string; reference: string; cashExpiryHours?: number }

export async function createPayLink(i: PayLinkInput, f: typeof fetch = fetch): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  try {
    const res = await f(`${API}/directpayv1/pay`, {
      method: 'POST',
      headers: { authorization: easykashKeys().apiKey, 'content-type': 'application/json' },
      // no paymentOptions: the customer sees every method that is switched on in the EasyKash dashboard
      body: JSON.stringify({ amount: i.amountEgp, currency: 'EGP', cashExpiry: i.cashExpiryHours ?? 24, name: i.name, email: i.email, mobile: i.mobile, redirectUrl: i.redirectUrl, customerReference: i.reference }),
      signal: AbortSignal.timeout(15000),
    })
    const data = (await res.json().catch(() => null)) as { redirectUrl?: unknown } | null
    const url = typeof data?.redirectUrl === 'string' ? data.redirectUrl : ''
    // only ever send the customer to EasyKash itself
    let host = ''
    try { const u = new URL(url); if (u.protocol === 'https:') host = u.hostname } catch { /* not a link */ }
    if (!res.ok || !(host === 'easykash.net' || host.endsWith('.easykash.net'))) {
      console.error('[easykash] pay link refused:', res.status, JSON.stringify(data).slice(0, 200))
      return { ok: false, message: 'The payment page could not be opened right now. Please try again in a minute or message us.' }
    }
    return { ok: true, url }
  } catch (err) {
    console.error('[easykash] pay link failed:', err instanceof Error ? err.message : err)
    return { ok: false, message: 'The payment page could not be opened right now. Please try again in a minute or message us.' }
  }
}

export type Inquiry = { status: string; amount: number; method: string; easykashRef: string }

/** Asks EasyKash about one payment. Null when they cannot be reached or do not know it. */
export async function inquire(reference: string, f: typeof fetch = fetch): Promise<Inquiry | null> {
  try {
    const res = await f(`${API}/cash-api/inquire`, { method: 'POST', headers: { authorization: easykashKeys().apiKey, 'content-type': 'application/json' }, body: JSON.stringify({ customerReference: reference }), signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    const d = (await res.json()) as Record<string, unknown>
    if (typeof d.status !== 'string') return null
    return { status: d.status, amount: Number(d.Amount), method: String(d.PaymentMethod ?? ''), easykashRef: String(d.easykashRef ?? '') }
  } catch { return null }
}
