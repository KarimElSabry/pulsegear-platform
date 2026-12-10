import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }))
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => h.db }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/seller-listing-deps', () => ({ liveDeps: () => ({ now: () => new Date('2026-12-10T10:00:00Z'), notify: async () => {}, email: async () => true, siteUrl: 'https://x.test', setProductStatus: async () => {}, deletePrivateFiles: async () => {} }) }))
vi.mock('@/lib/jobs', () => ({ withJobLog: (_n: string, fn: unknown) => fn }))

import { NextRequest } from 'next/server'
import { GET } from '../route'

const call = (headers: Record<string, string> = {}) => (GET as unknown as (r: NextRequest) => Promise<Response>)(new NextRequest('http://x/api/cron/listing-maintenance', { headers }))

beforeEach(() => {
  process.env.CRON_SECRET = 'cron-secret'
  process.env.ADMIN_SECRET = 'admin-secret'
  h.db = new FakeDb()
  h.db.seed('seller_listings', [])
  h.db.seed('seller_listing_photos', [])
})

describe('GET /api/cron/listing-maintenance', () => {
  it('refuses anyone without the cron secret or the admin cookie', async () => {
    expect((await call()).status).toBe(401)
    expect((await call({ authorization: 'Bearer wrong' })).status).toBe(401)
  })
  it('runs for the cron secret', async () => {
    const res = await call({ authorization: 'Bearer cron-secret' })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, reminded: 0, expired: 0, draftsDeleted: 0 })
  })
})
