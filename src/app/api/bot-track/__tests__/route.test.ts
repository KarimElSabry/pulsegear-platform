import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ result: { ok: true, order: { status: 'On its way' } } as Record<string, unknown>, seen: null as FormData | null }))
vi.mock('@/app/track-order/actions', () => ({ trackOrder: async (_p: unknown, f: FormData) => { h.seen = f; return h.result } }))
import { POST } from '../route'

const call = (body: unknown, auth = 'Bearer k-1') => POST(new Request('http://x/api/bot-track', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) }))
beforeEach(() => { process.env.BOT_FEED_KEY = 'k-1'; h.result = { ok: true, order: { status: 'On its way' } } })

describe('POST /api/bot-track', () => {
  it('needs the key', async () => {
    expect((await call({ order: 'PG-1', last4: '1234' }, 'Bearer x')).status).toBe(401)
    delete process.env.BOT_FEED_KEY
    expect((await call({ order: 'PG-1', last4: '1234' })).status).toBe(401)
  })
  it('passes the order ID and the last 4 digits to the public tracker and returns what it shows', async () => {
    const r = await (await call({ order: 'PG-3FA9C21B', last4: '4567' })).json()
    expect(r).toMatchObject({ found: true, order: { status: 'On its way' } })
    expect(h.seen?.get('order_code')).toBe('PG-3FA9C21B'); expect(h.seen?.get('phone_last4')).toBe('4567')
  })
  it('says "not found" the same way when the tracker refuses', async () => {
    h.result = { ok: false, message: 'We could not find an order' }
    expect(await (await call({ order: 'PG-1', last4: '0000' })).json()).toEqual({ found: false, message: 'We could not find an order' })
  })
})
