import { describe, expect, it, vi } from 'vitest'
import { FakeDb } from './fakeDb'
vi.mock('@/lib/brevo', () => ({ sendTransactionalEmail: vi.fn() }))
import { CONSENT_TEXT, confirmDelivery, ensureDeliveryLink, loadConfirmation } from '../delivery-confirm'
import { orderUpdateMail } from '../order-emails'

const D1 = '11111111-1111-4111-8111-111111111111'
const D2 = '22222222-2222-4222-8222-222222222222'
const SIG = `data:image/png;base64,${'A'.repeat(3000)}`
const who = { ip: '1.2.3.4', agent: 'phone', name: '  Mona   Ali ', signature: SIG }
function seeded() {
  const db = new FakeDb()
  db.seed('deals', [{ id: D1, checkout_code: 'PG-AAAA1111', order_code: null, item_title: 'Garmin Forerunner 55' }, { id: D2, checkout_code: 'PG-AAAA1111', order_code: null, item_title: 'HRM strap x2' }])
  db.seed('delivery_confirmations', []); db.seed('order_events', [])
  return db
}
const tokenOf = (url: string) => url.split('/').pop()!

describe('signed delivery confirmation', () => {
  it('makes one link per order, reuses it, and remembers the items the customer will sign for', async () => {
    const db = seeded()
    const a = await ensureDeliveryLink(db as never, [D1, D2])
    const b = await ensureDeliveryLink(db as never, [D1, D2])
    expect(a!.url).toMatch(/\/confirm-delivery\/[A-Za-z0-9_-]{32}$/)
    expect(b!.url).toBe(a!.url)
    expect(db.tables.delivery_confirmations).toHaveLength(1)
    expect((await loadConfirmation(db as never, tokenOf(a!.url)))!.items).toEqual(['Garmin Forerunner 55', 'HRM strap x2'])
    expect(await ensureDeliveryLink(db as never, ['nope'])).toBeNull()
  })
  it('saves the first signature only, with the name, the sentence agreed to and where it came from', async () => {
    const db = seeded(); const notify = vi.fn(async () => true)
    const token = tokenOf((await ensureDeliveryLink(db as never, [D1, D2]))!.url)
    expect(await confirmDelivery(db as never, token, who, { notify, now: new Date('2026-12-29T10:00:00Z') })).toBe('confirmed')
    expect(await confirmDelivery(db as never, token, { ...who, name: 'Someone Else', ip: '9.9.9.9' }, { notify, now: new Date('2026-12-30T10:00:00Z') })).toBe('already')
    expect(db.tables.delivery_confirmations[0]).toMatchObject({ confirmed_at: '2026-12-29T10:00:00.000Z', confirmed_ip: '1.2.3.4', signed_name: 'Mona Ali', signature_png: SIG, consent_text: CONSENT_TEXT })
    expect(db.tables.order_events.map((e) => e.deal_id).sort()).toEqual([D1, D2])
    expect(notify).toHaveBeenCalledTimes(1)
    expect((await ensureDeliveryLink(db as never, [D1]))!.confirmedAt).toBe('2026-12-29T10:00:00.000Z')
  })
  it('refuses a missing name, a missing or fake signature, and unknown links, and saves nothing', async () => {
    const db = seeded()
    const token = tokenOf((await ensureDeliveryLink(db as never, [D1]))!.url)
    expect(await confirmDelivery(db as never, token, { ...who, name: 'A' })).toBe('bad_name')
    expect(await confirmDelivery(db as never, token, { ...who, signature: '' })).toBe('bad_signature')
    expect(await confirmDelivery(db as never, token, { ...who, signature: `data:text/html;base64,${'A'.repeat(3000)}` })).toBe('bad_signature')
    expect(await confirmDelivery(db as never, token, { ...who, signature: `data:image/png;base64,${'A'.repeat(3000)}"><script>` })).toBe('bad_signature')
    expect(await confirmDelivery(db as never, 'x'.repeat(32), who)).toBe('not_found')
    expect(await confirmDelivery(db as never, "bad' or 1=1", who)).toBe('not_found')
    expect(db.tables.delivery_confirmations[0].confirmed_at ?? null).toBeNull()
  })
  it('the delivered email carries the confirm button', () => {
    const m = orderUpdateMail({ title: 'Delivered', code: 'PG-1', confirmUrl: 'https://shop.test/confirm-delivery/abc' })
    expect(m.html).toContain('https://shop.test/confirm-delivery/abc'); expect(m.html).toContain('Confirm I received my order')
  })
})
