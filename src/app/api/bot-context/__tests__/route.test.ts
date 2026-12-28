import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeDb } from '@/lib/__tests__/fakeDb'

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, seen: null as FormData | null }))
vi.mock('@/lib/supabase', () => ({ createAdminSupabaseClient: () => h.db }))
vi.mock('@/lib/promotions-service', () => ({ loadLiveSaleItems: async () => [{ productId: 1, price: 900 }] }))
vi.mock('@/app/track-order/actions', () => ({ trackOrder: async (_p: unknown, f: FormData) => { h.seen = f; return { ok: true, order: { status: 'On its way' } } } }))
vi.mock('@/lib/transcribe', () => ({ transcribeAudio: async (u: string) => (u.includes('bad') ? { ok: false, reason: 'nope' } : { ok: true, text: 'garmin swim' }) }))
import { GET, POST } from '../route'
import { pickOrderAndDigits } from '@/lib/bot-context'

const call = (body: unknown, auth = 'Bearer k-1') => POST(new Request('http://x/api/bot-context', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) }))

beforeEach(() => {
  process.env.BOT_FEED_KEY = 'k-1'; h.seen = null
  h.db = new FakeDb()
  h.db.seed('products', [
    { id: 1, title: 'Forerunner 255', brand: 'Garmin', category: 'watch', description: 'GPS running watch with swim tracking', condition: 'Very Good', price_egp: 1000, status: 'available', cost: 5 },
    { id: 2, title: 'Old one', brand: 'Polar', status: 'sold', price_egp: 1 },
  ])
  h.db.seed('promotions', [])
})

describe('client listings', () => {
  it('are left out of the catalog and the matches, and the context carries the marketplace and sell links', async () => {
    h.db.seed('products', [
      { id: 1, title: 'Forerunner 255', brand: 'Garmin', category: 'watch', description: 'GPS watch', condition: 'Very Good', price_egp: 1000, status: 'available' },
      { id: 3, title: 'Forerunner 265', brand: 'Garmin', category: 'watch', description: 'GPS watch', condition: 'Good', price_egp: 2000, status: 'available', client_listing: true },
    ])
    const r = await (await call({ text: 'garmin forerunner' })).json()
    expect(r.catalog).toContain('#1 '); expect(r.catalog).not.toContain('#3 ')
    expect(r.matches.products.map((p: { id: number }) => p.id)).toEqual([1])
    expect(r.marketplaceUrl).toMatch(/\/marketplace$/); expect(r.sellUrl).toMatch(/\/sell$/)
  })
})

describe('voice notes', () => {
  it('recognises a ManyChat media link in the text field by itself', async () => {
    const r = await (await call({ text: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1&signature=abc' })).json()
    expect(r.customerText).toBe('[voice note, may contain mistakes] garmin swim'); expect(r.voice.ok).toBe(true)
  })
  it('turns a media link that cannot be transcribed into an empty message (never sends the link on)', async () => {
    const h2 = await call({ text: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1&signature=bad' })
    const r = await h2.json()
    expect(r.customerText).toBe(''); expect(r.voice.ok).toBe(false)
  })
  it('uses the transcript as the customer text', async () => {
    const r = await (await call({ text: '', audio: 'https://x.fbsbx.com/a' })).json()
    expect(r.customerText).toBe('[voice note, may contain mistakes] garmin swim'); expect(r.voice).toEqual({ used: true, ok: true })
    expect(r.matches.products.map((p: { id: number }) => p.id)).toEqual([1])
  })
  it('keeps the typed text and reports the problem when transcription fails', async () => {
    const r = await (await call({ text: 'hi', audio: 'https://bad' })).json()
    expect(r.customerText).toBe('hi'); expect(r.voice).toEqual({ used: true, ok: false, problem: 'nope' })
  })
})

describe('POST /api/bot-context', () => {
  it('needs the key', async () => {
    expect((await call({ text: 'hi' }, 'Bearer x')).status).toBe(401)
    delete process.env.BOT_FEED_KEY
    expect((await call({ text: 'hi' })).status).toBe(401)
  })
  it('returns a compact catalog with the sale price, matches for the question, no private fields, no tracking', async () => {
    const r = await (await call({ text: 'does the garmin do swim tracking?' })).json()
    expect(r.catalog).toContain('#1 Garmin Forerunner 255 | Very Good | SALE 900 EGP (was 1000)')
    expect(r.catalog).not.toContain('Polar')
    expect(r.matches.products.map((p: { id: number }) => p.id)).toEqual([1])
    expect(r.tracking).toBeNull()
    expect(JSON.stringify(r)).not.toContain('cost')
  })
  it('also works as GET with the text in the address (what Make uses)', async () => {
    expect((await GET(new Request('http://x/api/bot-context?text=hi'))).status).toBe(401)
    const r = await (await GET(new Request(`http://x/api/bot-context?text=${encodeURIComponent('garmin "swim"\nplease')}`, { headers: { authorization: 'Bearer k-1' } }))).json()
    expect(r.matches.products.map((p: { id: number }) => p.id)).toEqual([1])
  })
  it('GET also accepts ?key= (POST does not)', async () => {
    expect((await GET(new Request('http://x/api/bot-context?text=hi&key=k-1'))).status).toBe(200)
    expect((await GET(new Request('http://x/api/bot-context?text=hi&key=k-1%20%0A'))).status).toBe(200)
    expect((await GET(new Request('http://x/api/bot-context?text=hi&key=bad'))).status).toBe(401)
    expect((await POST(new Request('http://x/api/bot-context?key=k-1', { method: 'POST', body: '{}' }))).status).toBe(401)
  })
  it('tracks the order when the message has an order ID and four digits', async () => {
    const r = await (await call({ text: 'where is PG-3fa9c21b? phone ends 4567' })).json()
    expect(r.tracking).toMatchObject({ found: true })
    expect(h.seen?.get('order_code')).toBe('PG-3FA9C21B'); expect(h.seen?.get('phone_last4')).toBe('4567')
  })
  it('does not mistake digits inside the order code or a long number for the phone digits', () => {
    expect(pickOrderAndDigits('PG-12345678 please')).toBeNull()
    expect(pickOrderAndDigits('PG-3FA9C21B 01234567890')).toBeNull()
    expect(pickOrderAndDigits('no code 1234')).toBeNull()
  })
})
