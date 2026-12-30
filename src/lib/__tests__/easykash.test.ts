import { describe, expect, it, vi } from 'vitest'
import { FakeDb } from './fakeDb'
import { createPayLink, readCallback, signatureValid } from '../easykash'
import { bookFeeOnSale, handleCallback, localMobile, paidOnline, settleByInquiry, startPayment } from '../online-payment-service'
import type { OrderRow } from '../checkout-service'
import { estimateFee, priceToReceive } from '../easykash-fees'

// the worked example from EasyKash's own documentation
const SECRET = 'da9fe30575517d987762a859842b5631'
const DOC = { ProductCode: 'EDV4471', Amount: '11.00', ProductType: 'Direct Pay', PaymentMethod: 'Cash Through Fawry', BuyerName: 'mee', BuyerEmail: 'test@mail.com', BuyerMobile: '0123456789', status: 'PAID', voucher: '', easykashRef: '2911105009', VoucherData: 'Direct Pay', customerReference: 'TEST11111',
  signatureHash: '0bd9ce502950ffa358314c170dace42e7ba3e0c776f5a32eb15c3d496bc9c294835036dd90d4f287233b800c9bde2f6591b6b8a1f675b6bfe64fd799da29d1d0' }

describe('EasyKash signature', () => {
  it('accepts the example from their documentation', () => expect(signatureValid(readCallback(DOC)!, SECRET)).toBe(true))
  it('refuses a changed amount, a changed reference, a wrong key and an empty key', () => {
    expect(signatureValid(readCallback({ ...DOC, Amount: '1.00' })!, SECRET)).toBe(false)
    expect(signatureValid(readCallback({ ...DOC, customerReference: 'OTHER' })!, SECRET)).toBe(false)
    expect(signatureValid(readCallback(DOC)!, 'wrong')).toBe(false)
    expect(signatureValid(readCallback(DOC)!, '')).toBe(false)
  })
  it('needs every signed field', () => { const { easykashRef: _drop, ...rest } = DOC; void _drop; expect(readCallback(rest)).toBeNull() })
})

describe('createPayLink', () => {
  const input = { amountEgp: 500, name: 'Mona', email: 'm@example.com', mobile: '01000000000', redirectUrl: 'https://shop.test/back', reference: 'PG-1-A' }
  const reply = (body: unknown, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })) as unknown as typeof fetch
  it('sends the amount in EGP with our reference and returns their page', async () => {
    const f = reply({ redirectUrl: 'https://www.easykash.net/DirectPayV1/ABC123' })
    expect(await createPayLink(input, f)).toEqual({ ok: true, url: 'https://www.easykash.net/DirectPayV1/ABC123' })
    const sent = JSON.parse((f as unknown as { mock: { calls: [string, { body: string }][] } }).mock.calls[0][1].body)
    expect(sent).toMatchObject({ amount: 500, currency: 'EGP', customerReference: 'PG-1-A', redirectUrl: 'https://shop.test/back' })
  })
  it('never sends the customer to a page that is not EasyKash', async () => {
    expect((await createPayLink(input, reply({ redirectUrl: 'https://evil.example/pay' }))).ok).toBe(false)
    expect((await createPayLink(input, reply({ redirectUrl: 'https://easykash.net.evil.example/pay' }))).ok).toBe(false)
    expect((await createPayLink(input, reply({}, false))).ok).toBe(false)
  })
})

const order = (over: Partial<OrderRow> = {}): OrderRow => ({ id: 'c1', code: 'PG-AAAA1111', view_token: 'tok', user_id: null, customer_name: 'Mona Ali', phone: '+201001234567', email: 'mona@example.com', address: 'Cairo', customer_note: null,
  discount_code: null, subtotal_egp: 1000, discount_egp: 0, total_egp: 1000, status: 'approved', hold_expires_at: null, review_note: null, reviewed_at: null, created_at: '2026-12-29T00:00:00Z', ...over })
function shop() {
  const db = new FakeDb()
  db.seed('online_payments', []); db.seed('order_events', []); db.seed('operating_expenses', [])
  db.seed('deals', [{ id: 'd1', checkout_id: 'c1', status: 'deposit_pending', selling_price_egp: 600 }, { id: 'd2', checkout_id: 'c1', status: 'deposit_pending', selling_price_egp: 400 }])
  return db
}
const ok = vi.fn(async () => ({ ok: true as const, url: 'https://www.easykash.net/DirectPayV1/X' }))
const paidCall = (reference: string, amount = 1000) => ({ reference, amount, method: 'Credit & Debit Card', easykashRef: 'EK1' })

describe('paying an order online', () => {
  it('starts only for an order you approved, for the full total, with a local mobile number', async () => {
    const db = shop()
    expect((await startPayment(db as never, order({ status: 'pending' }), { create: ok })).ok).toBe(false)
    expect(db.tables.online_payments).toHaveLength(0)
    const create = vi.fn(async (_i: { amountEgp: number; mobile: string; email: string }) => ({ ok: true as const, url: 'https://www.easykash.net/DirectPayV1/X' }))
    expect((await startPayment(db as never, order(), { create })).ok).toBe(true)
    expect(create.mock.calls[0][0]).toMatchObject({ amountEgp: 1000, mobile: '01001234567', email: 'mona@example.com' })
    expect(db.tables.online_payments[0]).toMatchObject({ checkout_id: 'c1', amount_egp: 1000, status: 'created' })
    expect(localMobile('01001234567')).toBe('01001234567')
  })
  it('refuses to start when a deposit is already marked paid', async () => {
    const db = shop(); db.tables.deals[0].status = 'deposit_paid'
    expect((await startPayment(db as never, order(), { create: ok })).ok).toBe(false)
  })
  it('an order already moved along, with no money recorded, can still be paid and is not moved back', async () => {
    const db = shop(); db.tables.deals[0].status = 'egypt_handling'; db.tables.deals[1].status = 'egypt_handling'
    expect((await startPayment(db as never, order(), { create: ok })).ok).toBe(true)
    const { settlePayment } = await import('../online-payment-service')
    expect(await settlePayment(db as never, paidCall(String(db.tables.online_payments[0].reference)))).toBe('paid')
    expect(db.tables.deals.map((d) => [d.status, d.deposit_amount_egp, d.remaining_amount_egp])).toEqual([['egypt_handling', 600, 0], ['egypt_handling', 400, 0]])
    expect((await startPayment(db as never, order(), { create: ok })).ok).toBe(false)
  })
  it('a signed PAID marks every item paid in full, once', async () => {
    const db = shop(); const notify = vi.fn(async () => true)
    await startPayment(db as never, order(), { create: ok })
    const reference = String(db.tables.online_payments[0].reference)
    const { settlePayment } = await import('../online-payment-service')
    expect(await settlePayment(db as never, paidCall(reference), { notify })).toBe('paid')
    expect(await settlePayment(db as never, paidCall(reference), { notify })).toBe('already')
    expect(db.tables.deals.map((d) => [d.status, d.deposit_amount_egp, d.remaining_amount_egp])).toEqual([['deposit_paid', 600, 0], ['deposit_paid', 400, 0]])
    expect(db.tables.order_events).toHaveLength(2)
    expect(await paidOnline(db as never, 'c1')).toBe(true)
    // the gateway fee is kept on the payment: (1000 x 2.5% + 5) x 1.14 = 34.20
    expect(db.tables.online_payments[0].fee_egp).toBe(34.2)
    // ...and each item's share lands on its sale once, when the sale is recorded
    db.seed('sales', [{ id: 's1', deal_id: 'd1' }]); db.seed('order_costs', [])
    expect(await bookFeeOnSale(db as never, 'd1')).toBe(20.52) // 600 of 1000
    expect(await bookFeeOnSale(db as never, 'd1')).toBe(0)
    expect(db.tables.order_costs).toHaveLength(1)
    expect(db.tables.order_costs[0]).toMatchObject({ sale_id: 's1', category: 'payment_fee', amount_egp: 20.52 })
    expect(await bookFeeOnSale(db as never, 'd2')).toBe(0) // no sale yet
    expect(notify).toHaveBeenCalledTimes(1)
    expect((await startPayment(db as never, order(), { create: ok })).ok).toBe(false) // cannot pay twice
  })
  it('never accepts less money than the order, an unknown reference, or an unsigned call', async () => {
    const db = shop(); const notify = vi.fn(async () => true)
    await startPayment(db as never, order(), { create: ok })
    const reference = String(db.tables.online_payments[0].reference)
    const { settlePayment } = await import('../online-payment-service')
    expect(await settlePayment(db as never, paidCall(reference, 10), { notify })).toBe('underpaid')
    expect(await settlePayment(db as never, paidCall('PG-NOPE'), { notify })).toBe('unknown')
    expect((await handleCallback(db as never, { ...DOC, customerReference: reference }, { secret: SECRET, notify })).status).toBe(401)
    expect((await handleCallback(db as never, { nothing: 'here' }, { secret: SECRET, notify })).status).toBe(400)
    expect(db.tables.deals.every((d) => d.status === 'deposit_pending')).toBe(true)
    expect(await paidOnline(db as never, 'c1')).toBe(false)
  })
  it('warns you when money arrives for an order that is no longer open', async () => {
    const db = shop(); const notify = vi.fn(async () => true)
    await startPayment(db as never, order(), { create: ok })
    for (const d of db.tables.deals) d.status = 'cancelled'
    const { settlePayment } = await import('../online-payment-service')
    await settlePayment(db as never, paidCall(String(db.tables.online_payments[0].reference)), { notify })
    expect(String(notify.mock.calls[0])).toContain('refund')
  })
  it('coming back from the payment page settles it by asking EasyKash, only when they say PAID', async () => {
    const db = shop()
    await startPayment(db as never, order(), { create: ok })
    expect(await settleByInquiry(db as never, 'c1', { ask: async () => ({ status: 'NEW', amount: 1000, method: '', easykashRef: '' }) })).toBe('not_paid')
    expect(await settleByInquiry(db as never, 'c1', { ask: async () => null })).toBe('not_paid')
    expect(await settleByInquiry(db as never, 'c1', { ask: async () => ({ status: 'PAID', amount: 1000, method: 'Mobile Wallet', easykashRef: 'EK2' }) })).toBe('paid')
  })
})

describe('estimated EasyKash fee (contract rates + 14% VAT)', () => {
  it('card: 2.5% + 5 EGP; wallet and Fawry: 2.5%; unknown methods count like a card', () => {
    expect(estimateFee('Credit & Debit Card', 30000, '')).toBe(860.7)
    expect(estimateFee('Mobile Wallet', 1000, '')).toBe(28.5)
    expect(estimateFee('Cash Through Fawry', 1000, '')).toBe(28.5)
    expect(estimateFee('Something New', 1000, '')).toBe(34.2)
  })
  it('is zero when the buyer pays the fees', () => expect(estimateFee('Credit & Debit Card', 30000, 'customer')).toBe(0))
  it('priceToReceive: paying the fee from the higher price leaves at least the wanted amount', () => {
    for (const m of ['card', 'wallet', 'valu', 'souhoola']) { const g = priceToReceive(m, 30000); expect(g - estimateFee(m, g, '')).toBeGreaterThanOrEqual(30000); expect(g - 1 - estimateFee(m, g - 1, '')).toBeLessThan(30000) }
  })
})

describe('client listings are never paid online', () => {
  it('refuses to start a payment when one item of the order is a client listing', async () => {
    const db = shop(); db.tables.deals[1].client_listing = true
    const create = vi.fn()
    const r = await startPayment(db as never, order(), { create: create as never })
    expect(r.ok).toBe(false)
    expect(create).not.toHaveBeenCalled()
    expect(db.tables.online_payments).toHaveLength(0)
  })
})
