import { describe, it, expect, vi } from 'vitest'
import { FakeDb } from './fakeDb'
import { visible } from '@/lib/visible'
import { buildBotFeed } from '@/lib/bot-feed'

vi.mock('@/lib/promotions-service', () => ({ loadLiveSaleItems: async () => [] }))

describe('hidden products', () => {
  it('are left out; a missing column hides nothing', () => {
    expect(visible([{ id: 1, hidden: true }, { id: 2, hidden: false }, { id: 3 }]).map((r) => r.id)).toEqual([2, 3])
    expect(visible(null)).toEqual([])
  })
  it('never reach the Instagram agent', async () => {
    const db = new FakeDb()
    await db.from('products').insert([{ id: 1, title: 'Test item', status: 'available', price_egp: 50, hidden: true }, { id: 2, title: 'Watch', status: 'available', price_egp: 900 }])
    const feed = await buildBotFeed(db as never)
    expect(feed.items.map((i) => i.title)).toEqual(['Watch'])
  })
})
