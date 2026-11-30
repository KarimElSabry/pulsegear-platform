import { beforeEach, describe, expect, it, vi } from 'vitest'

const st = { status: 'shipping', updates: [] as { table: string; row: Record<string, unknown> }[], failDate: false, statusCalls: [] as unknown[][] }

function fakeDb() {
  return {
    auth: { admin: { getUserById: async () => ({ data: { user: { id: 'u' } }, error: null }) } },
    from: (table: string) => ({
      select: () => ({ in: async (_c: string, ids: string[]) => ({ data: ids.map((id) => ({ id, status: st.status })), error: null }) }),
      update: (row: Record<string, unknown>) => ({
        in: async () => {
          if (st.failDate && 'expected_delivery_date' in row) return { error: { message: 'boom' } }
          st.updates.push({ table, row }); return { error: null }
        },
      }),
      insert: async () => ({ error: null }),
    }),
  }
}
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => fakeDb() }))
vi.mock('@/lib/admin-auth', () => ({ assertAdmin: async () => {} }))
vi.mock('@/lib/order-events', () => ({ logOrderEvent: async () => true }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../deals/actions', () => ({ updateDealStatus: async (...a: unknown[]) => { st.statusCalls.push(a) } }))

import { saveOrder } from '../actions'

const DEAL = '11111111-1111-4111-8111-111111111111'
const USER = '22222222-2222-4222-8222-222222222222'
const base = { deal_ids: DEAL, status: 'shipping', original_status: 'shipping', expected_delivery_date: '', original_expected_delivery_date: '', user_id: '', original_user_id: '', comment: '' }
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ ...base, ...o })) f.set(k, v); return f }

beforeEach(() => { st.status = 'shipping'; st.updates = []; st.failDate = false; st.statusCalls = [] })

describe('saveOrder (one Save for everything)', () => {
  it('saves status, delivery date and account in one go', async () => {
    const r = await saveOrder(null, form({ status: 'egypt_handling', expected_delivery_date: '2026-12-05', user_id: USER }))
    expect(r).toEqual({ ok: true, message: 'Saved: account, delivery date, status.' })
    expect(st.updates.map((u) => u.row)).toEqual([{ user_id: USER }, { expected_delivery_date: '2026-12-05' }])
    expect(st.statusCalls).toHaveLength(1)
  })
  it('writes only what changed', async () => {
    const r = await saveOrder(null, form({ expected_delivery_date: '2026-12-05' }))
    expect(r.ok).toBe(true)
    expect(st.updates).toHaveLength(1)
    expect(st.statusCalls).toHaveLength(0)
  })
  it('says so when nothing changed and writes nothing', async () => {
    const r = await saveOrder(null, form({}))
    expect(r).toEqual({ ok: true, message: 'Nothing to save: no changes.' })
    expect(st.updates).toHaveLength(0)
  })
  it('a comment alone is posted without changing the status', async () => {
    const r = await saveOrder(null, form({ comment: 'Packed' }))
    expect(r.message).toBe('Saved: comment.')
  })
  it('can clear the delivery date and unlink the account', async () => {
    await saveOrder(null, form({ original_expected_delivery_date: '2026-12-05', original_user_id: USER }))
    expect(st.updates.map((u) => u.row)).toEqual([{ user_id: null }, { expected_delivery_date: null }])
  })
  it('reports which part failed and still saves the others', async () => {
    st.failDate = true
    const r = await saveOrder(null, form({ status: 'egypt_handling', expected_delivery_date: '2026-12-05' }))
    expect(r.ok).toBe(false)
    expect(r.message).toContain('Saved status.')
    expect(r.message).toContain('Not saved: delivery date: boom')
    expect(st.statusCalls).toHaveLength(1)
  })
  it('refuses a missing order', async () => {
    const r = await saveOrder(null, form({ deal_ids: '' }))
    expect(r).toEqual({ ok: false, message: 'Missing order.' })
  })
})
