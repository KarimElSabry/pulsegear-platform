import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'
import { resetRateLimits } from '@/lib/rate-limit'

const U = '11111111-1111-4111-8111-111111111111'
const L = '33333333-3333-4333-8333-333333333333'

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, user: null as null | { id: string; email: string | null; confirmed: boolean }, calls: [] as string[] }))
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => h.db }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/require-user', () => ({
  requireConfirmedUser: async () => (h.user ? (h.user.confirmed ? { ok: true, user: h.user } : { ok: false, status: 403, message: 'Please confirm your email address first' }) : { ok: false, status: 401, message: 'Please log in first.' }),
}))
vi.mock('@/lib/seller-listing-deps', () => ({ liveDeps: () => ({ now: () => new Date('2026-12-10T10:00:00Z'), notify: async () => { h.calls.push('notify') }, email: async () => { h.calls.push('email'); return true }, siteUrl: 'https://x.test' }) }))

import { saveDraftAction, expressInterestAction, claimSoldAction, agreeCommissionAction, withdrawListingAction } from '../actions'

beforeEach(() => {
  h.db = new FakeDb()
  h.db.seed('seller_listings', [{ id: L, user_id: U, status: 'live', product_id: 7, commission_pct: 10 }])
  h.db.seed('seller_interests', [])
  h.user = { id: U, email: 's@x.com', confirmed: true }
  h.calls.length = 0
  resetRateLimits()
})

describe('seller actions: who may call them', () => {
  it('refuse visitors who are not logged in', async () => {
    h.user = null
    for (const r of [
      await saveDraftAction(null, {}),
      await expressInterestAction(7, { name: 'a', phone: '01012345678', message: 'hello' }),
      await claimSoldAction(L, ''),
      await agreeCommissionAction(L, 10),
      await withdrawListingAction(L),
    ]) expect(r.ok).toBe(false)
  })
  it('refuse an unconfirmed email', async () => {
    h.user = { id: U, email: 's@x.com', confirmed: false }
    const r = await saveDraftAction(null, {})
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/confirm/i)
  })
  it('a robot (honeypot filled) is told "ok" but nothing is stored or sent', async () => {
    const before = h.db.rows('seller_interests').length
    const r = await expressInterestAction(7, { name: 'bot', phone: '01012345678', message: 'spam spam' }, 'http://spam')
    expect(r.ok).toBe(true)
    expect(h.db.rows('seller_interests').length).toBe(before)
    expect(h.calls).toEqual([])
    const d = await saveDraftAction(null, { brand: 'x' }, 'filled')
    expect(d.ok).toBe(true)
    expect(d.id).toBeUndefined()
  })
  it('refuse a bad product id and an oversized message', async () => {
    expect((await expressInterestAction(-1, { name: 'a', phone: '1', message: 'm' })).ok).toBe(false)
    expect((await expressInterestAction(7, { name: 'a', phone: '1', message: 'x'.repeat(7000) })).ok).toBe(false)
  })
  it('another user cannot act on my listing', async () => {
    h.user = { id: '99999999-9999-4999-8999-999999999999', email: 'o@x.com', confirmed: true }
    expect((await withdrawListingAction(L)).ok).toBe(false)
    expect((await agreeCommissionAction(L, 10)).ok).toBe(false)
    expect(h.db.rows('seller_listings')[0].status).toBe('live')
  })
})
