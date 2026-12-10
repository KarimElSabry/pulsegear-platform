import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'
import { resetRateLimits } from '@/lib/rate-limit'

const U = '11111111-1111-4111-8111-111111111111'
const V = '22222222-2222-4222-8222-222222222222'
const L = '33333333-3333-4333-8333-333333333333'

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb & { storage?: unknown }, user: null as null | { id: string; email: string | null; confirmed: boolean }, files: new Map<string, Uint8Array>(), removed: [] as string[] }))
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => h.db }))
vi.mock('@/lib/require-user', () => ({
  requireConfirmedUser: async () => (h.user ? (h.user.confirmed ? { ok: true, user: h.user } : { ok: false, status: 403, message: 'confirm email' }) : { ok: false, status: 401, message: 'log in' }),
}))
vi.mock('@/lib/seller-listing-deps', () => ({ liveDeps: () => ({ now: () => new Date('2026-12-10T10:00:00Z') }) }))

import { POST as uploadUrl } from '../upload-url/route'
import { POST as attach } from '../photos/route'

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9])
const post = (fn: (req: Request) => Promise<Response>, body: unknown) => fn(new Request('http://x/api/sell', { method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' }, body: JSON.stringify(body) }))

beforeEach(() => {
  const db = new FakeDb() as FakeDb & { storage?: unknown }
  db.seed('seller_listings', [{ id: L, user_id: U, status: 'draft' }])
  db.seed('seller_listing_photos', [])
  db.storage = {
    from: () => ({
      createSignedUploadUrl: async (path: string) => ({ data: { token: `tok-${path}` }, error: null }),
      download: async (path: string) => { const f = h.files.get(path); return f ? { data: new Blob([f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer]), error: null } : { data: null, error: { message: 'not found' } } },
      remove: async (paths: string[]) => { h.removed.push(...paths); return { error: null } },
    }),
  }
  h.db = db; h.user = { id: U, email: 's@x.com', confirmed: true }; h.files.clear(); h.removed.length = 0
  resetRateLimits()
})

describe('POST /api/sell/upload-url', () => {
  it('needs a logged-in user with a confirmed email', async () => {
    h.user = null
    expect((await post(uploadUrl, { listingId: L, kind: 'dial' })).status).toBe(401)
    h.user = { id: U, email: null, confirmed: false }
    expect((await post(uploadUrl, { listingId: L, kind: 'dial' })).status).toBe(403)
  })
  it('hands out a link inside the seller’s own folder only', async () => {
    const res = await post(uploadUrl, { listingId: L, kind: 'dial' })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.path.startsWith(`${U}/${L}/dial-`)).toBe(true)
    expect(body.token).toContain(body.path)
  })
  it('refuses someone else’s listing, a bad kind, a closed listing and too many photos', async () => {
    h.user = { id: V, email: 'v@x.com', confirmed: true }
    expect((await post(uploadUrl, { listingId: L, kind: 'dial' })).status).toBe(404)
    h.user = { id: U, email: 's@x.com', confirmed: true }
    expect((await post(uploadUrl, { listingId: L, kind: 'exe' })).status).toBe(400)
    expect((await post(uploadUrl, { listingId: '../x', kind: 'dial' })).status).toBe(400)
    h.db.rows('seller_listings')[0].status = 'sold'
    expect((await post(uploadUrl, { listingId: L, kind: 'dial' })).status).toBe(409)
    h.db.rows('seller_listings')[0].status = 'draft'
    h.db.seed('seller_listing_photos', Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, listing_id: L, kind: 'other', path: `x${i}`, position: i })))
    expect((await post(uploadUrl, { listingId: L, kind: 'dial' })).status).toBe(409)
  })
  it('is rate limited', async () => {
    for (let i = 0; i < 40; i++) await post(uploadUrl, { listingId: L, kind: 'dial' })
    expect((await post(uploadUrl, { listingId: L, kind: 'dial' })).status).toBe(429)
  })
})

describe('POST /api/sell/photos (attach)', () => {
  const path = `${U}/${L}/dial-abc.jpg`
  it('checks what the file really is, then records it with its hash', async () => {
    h.files.set(path, JPEG)
    const res = await post(attach, { listingId: L, kind: 'dial', path })
    expect(res.status).toBe(200)
    const row = h.db.rows('seller_listing_photos')[0]
    expect(row).toMatchObject({ listing_id: L, kind: 'dial', path, size_bytes: JPEG.length })
    expect(String(row.sha256)).toMatch(/^[0-9a-f]{64}$/)
  })
  it('deletes and refuses a file that is not a JPG, PNG or WebP, whatever its name says', async () => {
    h.files.set(path, new TextEncoder().encode('<html><script>alert(1)</script></html>'))
    expect((await post(attach, { listingId: L, kind: 'dial', path })).status).toBe(415)
    expect(h.removed).toEqual([path]); expect(h.db.rows('seller_listing_photos')).toHaveLength(0)
  })
  it('deletes and refuses a file that is too large', async () => {
    const big = new Uint8Array(4_000_001); big.set(JPEG)
    h.files.set(path, big)
    expect((await post(attach, { listingId: L, kind: 'dial', path })).status).toBe(413)
    expect(h.removed).toEqual([path])
  })
  it('refuses a path outside the seller’s folder or listing, and traversal', async () => {
    h.files.set(`${V}/${L}/dial-abc.jpg`, JPEG)
    expect((await post(attach, { listingId: L, kind: 'dial', path: `${V}/${L}/dial-abc.jpg` })).status).toBe(400)
    expect((await post(attach, { listingId: L, kind: 'dial', path: `${U}/other/dial-abc.jpg` })).status).toBe(400)
    expect((await post(attach, { listingId: L, kind: 'dial', path: `${U}/${L}/../${V}/x.jpg` })).status).toBe(400)
    expect(h.db.rows('seller_listing_photos')).toHaveLength(0)
  })
  it('refuses to attach to a listing that belongs to someone else, and cleans up the file', async () => {
    h.db.rows('seller_listings')[0].user_id = V
    h.files.set(path, JPEG)
    expect((await post(attach, { listingId: L, kind: 'dial', path })).status).toBe(409)
    expect(h.removed).toEqual([path])
  })
  it('needs a confirmed login', async () => {
    h.user = null
    expect((await post(attach, { listingId: L, kind: 'dial', path })).status).toBe(401)
  })
})
