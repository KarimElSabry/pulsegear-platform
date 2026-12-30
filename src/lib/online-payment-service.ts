// src/lib/online-payment-service.ts
// Paying an order in full online (EasyKash). Server only; the database client is passed in, so it can be tested.
//
// LIFE OF A PAYMENT
//   start   -> only for an order YOU already approved (availability confirmed). A row "created" is saved and the customer goes to EasyKash.
//   settle  -> EasyKash confirms the money (signed callback, or our own inquiry). The row becomes "paid", every item of the order is marked
//              paid in full ("deposit paid", nothing due on delivery), the customer sees it on the tracker and you get a Telegram message.
// Money rules: a payment is settled once only; less money than the order total is never accepted; a payment for a cancelled order warns you to refund.

import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { logOrderEvent } from '@/lib/order-events'
import type { OrderRow } from '@/lib/checkout-service'
import { createPayLink, inquire, readCallback, signatureValid, type Inquiry } from '@/lib/easykash'
import { estimateFee } from '@/lib/easykash-fees'
import { todayCairo } from '@/lib/finance/range'
import { isClientListing } from '@/lib/sellers'

type Db = SupabaseClient
type PaymentRow = { id: string; checkout_id: string; order_code: string; reference: string; amount_egp: number; status: 'created' | 'paid'; created_at: string }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, '')
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} EGP`
// Is money already recorded on this item? Moving an order along (sourcing, shipping...) is not a payment, so those stay payable.
type DealMoney = { status: string; deposit_paid_at?: string | null; deposit_amount_egp?: number | null }
const hasMoney = (d: DealMoney) => !!d.deposit_paid_at || Number(d.deposit_amount_egp) > 0 || ['deposit_paid', 'delivered', 'remaining_pending', 'completed'].includes(d.status)

/** EasyKash wants the Egyptian form 01xxxxxxxxx; orders may hold +20 1xx or 0020 1xx. */
export const localMobile = (phone: string) => { const d = phone.replace(/\D/g, '').replace(/^00/, ''); return d.startsWith('20') && d.length === 12 ? `0${d.slice(2)}` : d }

export async function paidOnline(db: Db, checkoutId: string): Promise<boolean> {
  const { data } = await db.from('online_payments').select('id').eq('checkout_id', checkoutId).eq('status', 'paid').limit(1)
  return ((data as unknown[] | null) ?? []).length > 0
}

/** Items listed for a client are not ours, so they are never paid through the gateway (deposit or transfer only). */
export async function hasClientItem(db: Db, checkoutId: string): Promise<boolean> {
  const { data, error } = await db.from('deals').select('id, client_listing').eq('checkout_id', checkoutId)
  if (error) return true // cannot tell: stay on the safe side
  return ((data as { client_listing?: boolean | null }[] | null) ?? []).some(isClientListing)
}

export type StartDeps = { create?: typeof createPayLink; now?: Date; fallbackEmail?: string }

export async function startPayment(db: Db, order: OrderRow, deps: StartDeps = {}): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (order.status !== 'approved') return { ok: false, message: 'Online payment opens as soon as we confirm that your items are available. We will let you know.' }
  if (await paidOnline(db, order.id)) return { ok: false, message: 'This order is already paid. Thank you!' }
  if (await hasClientItem(db, order.id)) return { ok: false, message: 'This order includes an item listed by a client, so it cannot be paid online. Please use the deposit option below.' }
  // only when nothing was paid yet
  const { data: deals } = await db.from('deals').select('id, status, deposit_paid_at, deposit_amount_egp').eq('checkout_id', order.id)
  const live = ((deals as (DealMoney & { id: string })[] | null) ?? []).filter((d) => d.status !== 'cancelled')
  if (live.length === 0 || live.some(hasMoney)) return { ok: false, message: 'A payment is already recorded for this order. Please message us to pay the rest.' }
  const amount = Math.round(Number(order.total_egp))
  if (!(amount > 0)) return { ok: false, message: 'This order has nothing to pay.' }

  const now = deps.now ?? new Date()
  const reference = `${order.code}-${now.getTime().toString(36).toUpperCase()}` // a new reference for every try
  const { error } = await db.from('online_payments').insert({ checkout_id: order.id, order_code: order.code, reference, amount_egp: amount, status: 'created' })
  if (error) { console.error('[pay] could not save the payment try (did you run 20261229_02_online_payments.sql?):', error.message); return { ok: false, message: 'Online payment is not available right now. Please message us.' } }
  return (deps.create ?? createPayLink)({
    amountEgp: amount, name: order.customer_name, mobile: localMobile(order.phone), reference,
    email: order.email || deps.fallbackEmail || process.env.BREVO_SENDER_EMAIL || '', // EasyKash needs an email; an order without one uses the shop's
    redirectUrl: `${SITE_URL}/checkout/${order.code}?t=${order.view_token}&pay=back`,
  })
}

export type SettleDeps = { notify?: (html: string) => Promise<unknown>; now?: Date }
export type Settled = 'paid' | 'already' | 'unknown' | 'underpaid'

export async function settlePayment(db: Db, p: { reference: string; amount: number; method: string; easykashRef: string }, deps: SettleDeps = {}): Promise<Settled> {
  const notify = deps.notify ?? (async () => undefined)
  const { data: found } = await db.from('online_payments').select('*').eq('reference', p.reference).maybeSingle()
  const pay = found as PaymentRow | null
  if (!pay) { await notify(`⚠️ <b>EasyKash payment we do not know</b>\nReference ${esc(p.reference)}, ${esc(p.amount)} EGP. Check it in the EasyKash dashboard.`); return 'unknown' }
  if (pay.status === 'paid') return 'already'
  if (!(p.amount + 0.01 >= Number(pay.amount_egp))) {
    await notify(`⚠️ <b>EasyKash payment is LESS than the order</b>\nOrder ${esc(pay.order_code)}: paid ${esc(p.amount)} EGP, expected ${money(Number(pay.amount_egp))}. Nothing was marked paid. Check the EasyKash dashboard.`)
    return 'underpaid'
  }
  const at = (deps.now ?? new Date()).toISOString()
  // claim it first, so the callback and the customer coming back at the same moment cannot both settle it
  const { data: claimed } = await db.from('online_payments').update({ status: 'paid', paid_at: at, method: p.method.slice(0, 60), easykash_ref: p.easykashRef.slice(0, 60), paid_amount: p.amount }).eq('id', pay.id).eq('status', 'created').select('id')
  if (!claimed || claimed.length !== 1) return 'already'

  // The gateway fee (an estimate) is kept on the payment; bookFeeOnSale puts each item's share on its sale when the sale is recorded.
  const fee = estimateFee(p.method, p.amount)
  if (fee > 0) await db.from('online_payments').update({ fee_egp: fee }).eq('id', pay.id)

  const { data: deals } = await db.from('deals').select('id, status, deposit_paid_at, deposit_amount_egp, selling_price_egp').eq('checkout_id', pay.checkout_id)
  const open = ((deals as (DealMoney & { id: string; selling_price_egp: number | null })[] | null) ?? []).filter((d) => d.status !== 'cancelled' && !hasMoney(d))
  for (const d of open) {
    const status = d.status === 'deposit_pending' ? 'deposit_paid' : d.status // never move an order backwards
    await db.from('deals').update({ status, deposit_paid_at: at, deposit_amount_egp: Number(d.selling_price_egp) || 0, remaining_amount_egp: 0 }).eq('id', d.id).eq('status', d.status)
    await logOrderEvent(db, { dealId: d.id, status, comment: 'We received your full payment online. Thank you! Nothing is due on delivery.' })
  }
  const head = `Order ${esc(pay.order_code)} · ${money(p.amount)} · ${esc(p.method)} · EasyKash ref ${esc(p.easykashRef)}`
  if (open.length === 0) await notify(`🚨 <b>Paid online, but the order is not open</b>\n${head}\nThe order was cancelled or already marked paid. Check it and refund through EasyKash if needed.`)
  else await notify(`💳 <b>Paid in full online</b>\n${head}\nNothing to collect on delivery.${fee > 0 ? ` Estimated EasyKash fee: ${fee} EGP (goes on the order costs when the sale is recorded).` : ''}`)
  return 'paid'
}

/** EasyKash calls this after a successful payment. Only a correctly signed "PAID" is acted on. */
export async function handleCallback(db: Db, raw: Record<string, unknown>, deps: SettleDeps & { secret: string }): Promise<{ status: number; result: string }> {
  const c = readCallback(raw)
  if (!c) return { status: 400, result: 'missing fields' }
  if (!signatureValid(c, deps.secret)) return { status: 401, result: 'bad signature' }
  if (c.status !== 'PAID') return { status: 200, result: 'ignored' }
  const amount = Number(c.Amount)
  if (!Number.isFinite(amount)) return { status: 400, result: 'bad amount' }
  return { status: 200, result: await settlePayment(db, { reference: c.customerReference, amount, method: c.PaymentMethod, easykashRef: c.easykashRef }, deps) }
}

/** The customer came back from EasyKash and the callback has not arrived (yet): ask EasyKash ourselves about the latest try. */
export async function settleByInquiry(db: Db, checkoutId: string, deps: SettleDeps & { ask?: (reference: string) => Promise<Inquiry | null> } = {}): Promise<Settled | 'not_paid'> {
  const { data } = await db.from('online_payments').select('*').eq('checkout_id', checkoutId).eq('status', 'created').order('created_at', { ascending: false }).limit(1)
  const pay = ((data as PaymentRow[] | null) ?? [])[0]
  if (!pay) return 'not_paid'
  const answer = await (deps.ask ?? inquire)(pay.reference)
  if (!answer || answer.status !== 'PAID' || !Number.isFinite(answer.amount)) return 'not_paid'
  return settlePayment(db, { reference: pay.reference, amount: answer.amount, method: answer.method, easykashRef: answer.easykashRef }, deps)
}

/**
 * Puts this item's share of the EasyKash fee on its sale as an order cost ("payment_fee"), once. Called whenever a deal is written to Sales.
 * Never throws: a missing table or fee only means nothing is added.
 */
export async function bookFeeOnSale(db: Db, dealId: string, now = new Date()): Promise<number> {
  try {
    const { data: deal } = await db.from('deals').select('checkout_id, selling_price_egp').eq('id', dealId).maybeSingle()
    const d = deal as { checkout_id: string | null; selling_price_egp: number | null } | null
    if (!d?.checkout_id) return 0
    const { data: pays } = await db.from('online_payments').select('order_code, method, amount_egp, fee_egp').eq('checkout_id', d.checkout_id).eq('status', 'paid').limit(1)
    const pay = ((pays as { order_code: string; method: string | null; amount_egp: number; fee_egp: number | null }[] | null) ?? [])[0]
    if (!pay || !(Number(pay.fee_egp) > 0) || !(Number(pay.amount_egp) > 0)) return 0
    const { data: sale } = await db.from('sales').select('id').eq('deal_id', dealId).maybeSingle()
    const saleId = (sale as { id: string } | null)?.id
    if (!saleId) return 0
    const { data: had } = await db.from('order_costs').select('id').eq('sale_id', saleId).eq('category', 'payment_fee').limit(1)
    if (((had as unknown[] | null) ?? []).length > 0) return 0 // already there (added before, or typed in by hand)
    const share = Math.round(Number(pay.fee_egp) * (Number(d.selling_price_egp) || 0) / Number(pay.amount_egp) * 100) / 100
    if (!(share > 0)) return 0
    const { error } = await db.from('order_costs').insert({ sale_id: saleId, category: 'payment_fee', amount_egp: share, incurred_at: todayCairo(now), note: `EasyKash fee (estimate) · order ${pay.order_code} · ${String(pay.method ?? '').slice(0, 40)}` })
    if (error) { console.error('[pay] fee not added to the order costs:', error.message); return 0 }
    return share
  } catch (e) { console.error('[pay] fee not added to the order costs:', e); return 0 }
}
