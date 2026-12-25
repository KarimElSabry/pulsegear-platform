import { describe, expect, it, vi } from 'vitest'
import { FakeDb } from './fakeDb'
vi.mock('@/lib/brevo', () => ({ sendTransactionalEmail: vi.fn() }))
import { notifyOrderCustomers, orderUpdateMail } from '../order-emails'

const D1 = '11111111-1111-4111-8111-111111111111'
const D2 = '22222222-2222-4222-8222-222222222222'

describe('orderUpdateMail', () => {
  it('says what changed, names the order and links to the tracker', () => {
    const m = orderUpdateMail({ customerName: 'Mona Ali', code: 'PG-3FA9C21B', title: 'Arrived in Egypt', comment: 'Customs is clearing it', expected: '20 Nov', siteUrl: 'https://shop.test/' })
    expect(m.subject).toBe('Your Pulse Gear order PG-3FA9C21B: Arrived in Egypt')
    expect(m.html).toContain('Hi Mona')
    expect(m.html).toContain('Customs is clearing it')
    expect(m.html).toContain('Expected delivery: 20 Nov')
    expect(m.html).toContain('https://shop.test/track-order?code=PG-3FA9C21B')
  })
  it('keeps code-like text out of the email (Brevo refuses it)', () => {
    const m = orderUpdateMail({ customerName: '<script>x</script>', code: 'PG-1', title: 'On its way', comment: 'click onload=bad() {{x}} <b>hi</b>' })
    expect(m.html).not.toMatch(/<script|onload\s*=|\{\{|<b>/i)
  })
})

function seeded() {
  const db = new FakeDb()
  db.seed('deals', [
    { id: D1, user_id: null, checkout_id: 'c1', checkout_code: 'PG-AAAA1111', order_code: null, customer_name: 'Mona Ali', expected_delivery_date: null },
    { id: D2, user_id: null, checkout_id: 'c1', checkout_code: 'PG-AAAA1111', order_code: null, customer_name: 'Mona Ali', expected_delivery_date: null },
  ])
  db.seed('checkout_orders', [{ id: 'c1', email: 'mona@example.com' }])
  return db
}

describe('notifyOrderCustomers', () => {
  it('sends ONE email for an order with several items', async () => {
    const send = vi.fn(async (_m: { to: string; subject: string; html: string }) => true)
    const r = await notifyOrderCustomers(seeded() as never, [D1, D2], { title: 'Item purchased' }, { send })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'mona@example.com' })
    expect(r).toBe('Customer emailed.')
  })
  it('falls back to the linked account email, and says so when there is no address at all', async () => {
    const db = new FakeDb()
    db.seed('deals', [{ id: D1, user_id: 'u1', checkout_id: null, checkout_code: null, order_code: 'PG-BBBB2222', customer_name: 'Sam', expected_delivery_date: null }])
    const send = vi.fn(async (_m: { to: string; subject: string; html: string }) => true)
    expect(await notifyOrderCustomers(db as never, [D1], { title: 'x' }, { send, accountEmail: async () => 'sam@example.com' })).toBe('Customer emailed.')
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'sam@example.com' })
    send.mockClear()
    expect(await notifyOrderCustomers(db as never, [D1], { title: 'x' }, { send, accountEmail: async () => null })).toMatch(/no email address/)
    expect(send).not.toHaveBeenCalled()
  })
  it('never throws: a refused or crashing email only changes the note', async () => {
    expect(await notifyOrderCustomers(seeded() as never, [D1], { title: 'x' }, { send: async () => false })).toMatch(/refused/)
    expect(await notifyOrderCustomers(seeded() as never, [D1], { title: 'x' }, { send: async () => { throw new Error('boom') } })).toMatch(/something went wrong/)
  })
})
