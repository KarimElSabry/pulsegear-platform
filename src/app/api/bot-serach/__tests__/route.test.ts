import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }))
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => h.db }))
import { GET } from '../route'
import { searchWords } from '@/lib/bot-search'

const call = (q: string, headers: Record<string, string> = { authorization: 'Bearer k-1' }) => GET(new Request(`http://x/api/bot-search?q=${encodeURIComponent(q)}`, { headers }))

beforeEach(() => {
  process.env.BOT_FEED_KEY = 'k-1'
  h.db = new FakeDb()
  h.db.seed('products', [
    { id: 1, title: 'Forerunner 255', brand: 'Garmin', category: 'watch', description: 'GPS running watch, swim tracking', price_egp: 1000, status: 'available', cost: 5 },
    { id: 2, title: 'Fenix 7', brand: 'Garmin', category: 'watch', description: 'GPS, swim', price_egp: 2000, status: 'sold' },
  ])
})

describe('GET /api/bot-search', () => {
  it('is closed without the key', async () => {
    expect((await call('gps', {})).status).toBe(401)
    delete process.env.BOT_FEED_KEY
    expect((await call('gps')).status).toBe(401)
  })
  it('finds available products whose text has every word, never sold ones or private fields', async () => {
    const body = await (await call('GPS swim')).json()
    expect(body.products.map((p: { id: number }) => p.id)).toEqual([1])
    expect(JSON.stringify(body)).not.toContain('cost')
    expect((await (await call('gps zzzz')).json()).products).toEqual([])
  })
  it('handles empty and odd input without errors', async () => {
    expect((await (await call('')).json()).products).toEqual([])
    expect(searchWords("a'; drop table,(x)")).toEqual(['drop', 'table'])
  })
})
