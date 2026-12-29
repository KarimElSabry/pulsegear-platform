// src/lib/delivery-confirm.ts
// Signed proof of receipt: a private link per order. The customer sees the items, types their name, signs on the screen and confirms.
// Saved: the items, the sentence agreed to, name, signature picture, time, network address and browser.
// The row is never deleted by the app (the payment gateway contract asks for 18 months of proof).

import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { logOrderEvent } from '@/lib/order-events'

export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{32}$/
/** The sentence the customer signs. Stored with every signature, so a later change of wording never changes old records. */
export const CONSENT_TEXT = 'I confirm that I received the item(s) listed above from Pulse Gear Egypt, and I consent to this confirmation being kept as proof of delivery.'
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/
// shortcut: an empty signature box is only refused by its size (the page also refuses it before sending), upgrade to real ink detection if blank signatures ever show up
const MIN_SIGNATURE = 2000
const MAX_SIGNATURE = 300_000

type Row = { order_ref: string; deal_ids: string[] | null; token: string; confirmed_at: string | null; items: string | null; signed_name: string | null }
export type Confirmation = { orderRef: string; items: string[]; confirmedAt: string | null; signedName: string | null }

/** The link for one order (made once, then reused). Null when the order is unknown or the table is missing (SQL not run yet). */
export async function ensureDeliveryLink(db: SupabaseClient, dealIds: string[]): Promise<{ url: string; confirmedAt: string | null } | null> {
  const { data: deals } = await db.from('deals').select('id, checkout_code, order_code, item_title').in('id', dealIds)
  const list = (deals as { id: string; checkout_code: string | null; order_code: string | null; item_title?: string | null }[] | null) ?? []
  if (!list.length) return null
  const orderRef = list[0].checkout_code ?? list[0].order_code ?? list[0].id
  const items = list.map((d) => (d.item_title ?? '').trim()).filter(Boolean).join('\n') || null
  // two admins pressing Save together still end with one row: the second insert is ignored
  await db.from('delivery_confirmations').upsert({ order_ref: orderRef, deal_ids: list.map((d) => d.id), items, token: randomBytes(24).toString('base64url') }, { onConflict: 'order_ref', ignoreDuplicates: true })
  const { data, error } = await db.from('delivery_confirmations').select('token, confirmed_at').eq('order_ref', orderRef).maybeSingle()
  if (error || !data) { if (error) console.error('[delivery-confirm] link failed (did you run 20261229_01_delivery_confirmations.sql?):', error.message); return null }
  const row = data as Pick<Row, 'token' | 'confirmed_at'>
  return { url: `${SITE_URL}/confirm-delivery/${row.token}`, confirmedAt: row.confirmed_at }
}

export async function loadConfirmation(db: SupabaseClient, token: string): Promise<Confirmation | null> {
  if (!TOKEN_SHAPE.test(token)) return null
  const { data } = await db.from('delivery_confirmations').select('order_ref, confirmed_at, items, signed_name').eq('token', token).maybeSingle()
  const row = data as Pick<Row, 'order_ref' | 'confirmed_at' | 'items' | 'signed_name'> | null
  return row ? { orderRef: row.order_ref, items: (row.items ?? '').split('\n').filter(Boolean), confirmedAt: row.confirmed_at, signedName: row.signed_name } : null
}

export type Signed = { ip: string; agent: string; name: string; signature: string }
export type ConfirmResult = 'confirmed' | 'already' | 'not_found' | 'bad_name' | 'bad_signature'

/** Saves the signed confirmation once. A second try changes nothing, so the first signature stays the proof. */
export async function confirmDelivery(db: SupabaseClient, token: string, who: Signed, deps: { notify?: (html: string) => Promise<unknown>; now?: Date } = {}): Promise<ConfirmResult> {
  if (!TOKEN_SHAPE.test(token)) return 'not_found'
  const name = who.name.replace(/\s+/g, ' ').trim()
  if (name.length < 3 || name.length > 80) return 'bad_name'
  if (who.signature.length < MIN_SIGNATURE || who.signature.length > MAX_SIGNATURE || !PNG.test(who.signature)) return 'bad_signature'
  const at = (deps.now ?? new Date()).toISOString()
  const { data } = await db.from('delivery_confirmations')
    .update({ confirmed_at: at, confirmed_ip: who.ip.slice(0, 64), confirmed_agent: who.agent.slice(0, 300), signed_name: name, signature_png: who.signature, consent_text: CONSENT_TEXT })
    .eq('token', token).is('confirmed_at', null).select('order_ref, deal_ids')
  const row = ((data as Pick<Row, 'order_ref' | 'deal_ids'>[] | null) ?? [])[0]
  if (!row) return (await loadConfirmation(db, token)) ? 'already' : 'not_found'
  for (const dealId of row.deal_ids ?? []) await logOrderEvent(db, { dealId, title: 'Receipt confirmed', comment: 'The customer signed that the order was received.' })
  const safe = (s: string) => s.replace(/[&<>]/g, '')
  await deps.notify?.(`📦 <b>Customer signed for the delivery</b>\nOrder ${safe(row.order_ref)}\nSigned by: ${safe(name)}`)
  return 'confirmed'
}
