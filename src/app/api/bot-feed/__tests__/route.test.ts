import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }))
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => h.db }))
vi.mock('@/lib/promotions-service', () => ({ loadLiveSaleItems: async () => [{ productId: 1, price: 900 }] }))
import { GET } from '../route'

const call = (headers: Record<string, string> = {}, q = '') => GET(new Request(`http://x/api/bot-feed${q}`, { headers }))

beforeEach(() => {
  process.env.BOT_FEED_KEY = 'k-123'
  h.db = new FakeDb()
  h.db.seed('products', [{ id: 1, title: 'Forerunner 255', brand: 'Garmin', condition: 'Very Good', price_egp: 1000, status: 'available', client_listing: true, cost: 5 }, { id: 2, title: 'Sold one', status: 'sold', price_egp: 1 }])
  h.db.seed('promotions', [{ name: 'Winter', starts_at: null, ends_at: null, is_active: true }, { name: 'Old', starts_at: null, ends_at: '2020-01-01T00:00:00Z', is_active: true }])
})

describe('GET /api/bot-feed', () => {
  it('is closed without the right key, and when no key is configured', async () => {
    expect((await call()).status).toBe(401)
    expect((await call({ authorization: 'Bearer nope' })).status).toBe(401)
    delete process.env.BOT_FEED_KEY
    expect((await call({ authorization: 'Bearer k-123' })).status).toBe(401)
  })
  it('lists only available items with the sale price, live campaigns, and no private fields', async () => {
    const res = await call({ authorization: 'Bearer k-123' })
    const body = await res.json()
    expect(body.items).toHaveLength(1)
    expect(body.items[0]).toMatchObject({ id: 1, priceEgp: 1000, salePriceEgp: 900, clientListing: true })
    expect(JSON.stringify(body)).not.toContain('cost')
    expect(body.campaigns.map((c: { name: string }) => c.name)).toEqual(['Winter'])
    expect((await call({}, '?key=k-123')).status).toBe(200)
  })
})
