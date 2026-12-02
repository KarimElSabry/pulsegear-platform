import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'

const db = new FakeDb()
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => db }))
vi.mock('@/lib/admin-auth', () => ({ assertAdmin: async () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/finance/fx', () => ({ getEgpPerEur: async () => ({ rate: 60, source: 'live' }) }))

import { saveProductPricing } from '../actions'

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f }

beforeEach(() => {
  db.seed('products', [{ id: 1, title: 'A', price_egp: 1000, original_price: 99, cost_eur: 80, follows_eur: false }, { id: 2, title: 'B', price_egp: 2000, original_price: 150, follows_eur: false }])
  db.seed('pricing_settings', [{ id: 1 }])
})

describe('saveProductPricing: euro prices', () => {
  it('saves the corrected store price and cost together', async () => {
    const r = await saveProductPricing(null, form({ ids: '1,2', store_1: '89.5', cost_1: '70', store_2: '150', cost_2: '' }))
    expect(r.ok).toBe(true)
    expect(db.rows('products')[0]).toMatchObject({ original_price: 89.5, cost_eur: 70 })
    expect(db.rows('products')[1]).toMatchObject({ original_price: 150, cost_eur: null })
  })
  it('refuses a typo and saves nothing at all', async () => {
    const r = await saveProductPricing(null, form({ ids: '1,2', store_1: '89x', cost_1: '70', store_2: '1', cost_2: '' }))
    expect(r.ok).toBe(false)
    expect(r.message).toContain('Nothing saved')
    expect(db.rows('products')[0]).toMatchObject({ original_price: 99, cost_eur: 80 })
    expect(db.rows('products')[1].original_price).toBe(150)
  })
})
