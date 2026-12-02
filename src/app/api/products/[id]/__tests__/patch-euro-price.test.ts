import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }))
h.db = new FakeDb()
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: (t: string) => h.db.from(t) }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://x'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'

import { NextRequest } from 'next/server'
import { PATCH } from '../route'
const db = h.db

const patch = (body: Record<string, unknown>) =>
  PATCH(new NextRequest('http://x/api/products/1', { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id: '1' }) })

beforeEach(() => db.seed('products', [{ id: 1, slug: 'a', title: 'A', price_egp: 1000, original_price: 99 }]))

describe('PATCH /api/products/:id, official euro price', () => {
  it('saves a corrected euro price without touching the EGP price', async () => {
    const res = await patch({ original_price: '89.5' })
    expect(res.status).toBe(200)
    expect(db.rows('products')[0]).toMatchObject({ original_price: 89.5, price_egp: 1000 })
  })
  it('clears it when empty', async () => {
    await patch({ original_price: '' })
    expect(db.rows('products')[0].original_price).toBeNull()
  })
  it('refuses a typo and changes nothing', async () => {
    for (const bad of ['abc', '0', '-3']) {
      const res = await patch({ original_price: bad, title: 'Changed' })
      expect(res.status).toBe(400)
    }
    expect(db.rows('products')[0]).toMatchObject({ original_price: 99, title: 'A' })
  })
  it('leaves it alone when the field is not sent', async () => {
    await patch({ title: 'B' })
    expect(db.rows('products')[0]).toMatchObject({ original_price: 99, title: 'B' })
  })
})
