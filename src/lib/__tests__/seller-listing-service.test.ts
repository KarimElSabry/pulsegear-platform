import { beforeEach, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { FakeDb } from './fakeDb'
import * as svc from '../seller-listing-service'
import type { Deps } from '../seller-listing-service'
import type { Mail } from '../seller-emails'

const asDb = (f: FakeDb) => f as unknown as SupabaseClient
const SELLER = { id: '11111111-1111-4111-8111-111111111111', email: 'sara@example.com' }
const OTHER = { id: '22222222-2222-4222-8222-222222222222', email: 'omar@example.com' }
const BUYER = { id: '33333333-3333-4333-8333-333333333333', email: 'buyer@example.com' }
const FORM = { details: { owner: 'second', boughtOn: '2024-03', usedMonths: 14, receipt: 'no', warranty: 'no', warrantyUntil: '', included: ['charger', 'box'], includedOther: '', scratches: 'light', scratchNotes: '', negotiable: 'some', batteryGpsHours: 30, batteryDays: 9, batteryHealth: 'good', problems: 'none', problemsText: '' }, brand: 'Garmin', model: 'Forerunner 965', serialNumber: '3AB123456', condition: 'Very good', description: 'Used for one season, no scratches on the screen, strap replaced once.', city: 'Maadi', region: 'Cairo', askingNetEgp: 30000, contactName: 'Sara Ali', contactPhone: '+201001234567' }

let db: FakeDb
let t0: Date
const sent: { to: string; subject: string; html: string }[] = []
const tg: string[] = []
const shop = { created: [] as unknown[], updated: [] as unknown[], status: [] as unknown[][], removed: [] as number[], added: [] as string[][], removedImgs: [] as string[][], alerts: [] as unknown[][], deletedFiles: [] as string[], failCreate: false, failCopy: false }
let nextProduct = 100

const deps = (over: Partial<Deps> = {}): Deps => ({
  siteUrl: 'https://example.test', now: () => t0,
  email: async (to, m: Mail) => { if (to) sent.push({ to, ...m }) },
  notify: async (h) => { tg.push(h) },
  createProduct: async (p, urls) => { if (shop.failCreate) throw new Error('shop down'); shop.created.push({ p, urls }); return { id: nextProduct++, slug: 'x' } },
  updateProduct: async (id, patch) => { shop.updated.push({ id, patch }) },
  setProductStatus: async (...a) => { shop.status.push(a) },
  removeProduct: async (id) => { shop.removed.push(id); return 'hidden' },
  addProductImages: async (id, urls) => { shop.added.push(urls) },
  removeProductImages: async (id, urls) => { shop.removedImgs.push(urls) },
  copyPhotoToShop: async (path) => (shop.failCopy ? null : `https://cdn.test/${path}`),
  deletePrivateFiles: async (paths) => { shop.deletedFiles.push(...paths) },
  priceDropAlert: async (...a) => { shop.alerts.push(a); return 2 },
  ...over,
})

const KINDS = ['wear', 'dial', 'caseback', 'side', 'clasp', 'scratch', 'box_papers']
async function draftWithPhotos(user = SELLER, form: Record<string, unknown> = FORM, kinds = KINDS) {
  const r = await svc.createListing(asDb(db), user, form, deps())
  if (!r.ok) throw new Error(r.message)
  for (const [i, k] of kinds.entries()) {
    const p = await svc.addPhoto(asDb(db), user.id, r.id, { kind: k, path: `${user.id}/${r.id}/${k}-${i}.jpg`, sizeBytes: 1000, sha256: `h-${r.id}-${k}` }, deps())
    if (!p.ok) throw new Error(p.message)
  }
  return r.id
}
const submitted = async (user = SELLER) => { const id = await draftWithPhotos(user); const r = await svc.submitListing(asDb(db), user.id, id, { terms: true, privacy: true }, deps()); expect(r.ok).toBe(true); return id }
const live = async (price = 36000) => { const id = await submitted(); const r = await svc.approveListing(asDb(db), id, { listPriceEgp: price }, deps()); expect(r.ok).toBe(true); return id }
const row = (id: string) => db.rows('seller_listings').find((l) => l.id === id)!

beforeEach(() => {
  db = new FakeDb(); t0 = new Date('2026-12-10T10:00:00Z'); sent.length = 0; tg.length = 0; nextProduct = 100
  Object.assign(shop, { created: [], updated: [], status: [], removed: [], added: [], removedImgs: [], alerts: [], deletedFiles: [], failCreate: false, failCopy: false })
})

describe('sending a listing', () => {
  it('needs a complete form, the three required photos and the consent', async () => {
    const r = await svc.createListing(asDb(db), SELLER, { ...FORM, serialNumber: '' }, deps()); if (!r.ok) throw new Error()
    expect((await svc.submitListing(asDb(db), SELLER.id, r.id, { terms: true, privacy: true }, deps())).ok).toBe(false)
    const id = await draftWithPhotos(SELLER, FORM, ['dial', 'side', 'clasp', 'other'])
    const noWear = await svc.submitListing(asDb(db), SELLER.id, id, { terms: true, privacy: true }, deps())
    expect(noWear).toMatchObject({ ok: false }); expect((noWear as { message: string }).message).toContain('On your wrist')
    const ok = await draftWithPhotos()
    expect((await svc.submitListing(asDb(db), SELLER.id, ok, { terms: true, privacy: false }, deps())).ok).toBe(false)
    expect((await svc.submitListing(asDb(db), SELLER.id, ok, { terms: true, privacy: true }, deps())).ok).toBe(true)
    expect(row(ok)).toMatchObject({ status: 'submitted', terms_version: '2026-12-v1' })
    expect(tg.join()).toContain('New seller listing')
    expect(sent[0]).toMatchObject({ to: 'sara@example.com' })
  })
  it('cannot be sent twice', async () => {
    const id = await submitted()
    expect((await svc.submitListing(asDb(db), SELLER.id, id, { terms: true, privacy: true }, deps())).ok).toBe(false)
  })
  it('limits unfinished listings, and refuses blocked sellers', async () => {
    for (let i = 0; i < 3; i++) await svc.createListing(asDb(db), SELLER, FORM, deps())
    expect((await svc.createListing(asDb(db), SELLER, FORM, deps())).ok).toBe(false)
    await svc.setSellerBlocked(asDb(db), OTHER.id, true, 'scam', deps())
    expect((await svc.createListing(asDb(db), OTHER, FORM, deps())).ok).toBe(false)
  })
  it('never lets one user touch another user’s listing or photos', async () => {
    const id = await draftWithPhotos()
    expect((await svc.saveListing(asDb(db), OTHER.id, id, FORM, deps())).ok).toBe(false)
    expect((await svc.submitListing(asDb(db), OTHER.id, id, { terms: true, privacy: true }, deps())).ok).toBe(false)
    expect((await svc.withdrawListing(asDb(db), OTHER.id, id, deps())).ok).toBe(false)
    const photoId = db.rows('seller_listing_photos')[0].id as string
    expect((await svc.removePhoto(asDb(db), OTHER.id, photoId, deps())).ok).toBe(false)
    expect((await svc.addPhoto(asDb(db), OTHER.id, id, { kind: 'other', path: `${OTHER.id}/${id}/x.jpg`, sizeBytes: 1, sha256: 'z' }, deps())).ok).toBe(false)
    expect(db.rows('seller_listing_photos')).toHaveLength(7)
  })
  it('refuses a photo path that is not inside the seller’s own folder', async () => {
    const r = await svc.createListing(asDb(db), SELLER, FORM, deps()); if (!r.ok) throw new Error()
    expect((await svc.addPhoto(asDb(db), SELLER.id, r.id, { kind: 'dial', path: `${OTHER.id}/${r.id}/a.jpg`, sizeBytes: 1, sha256: 'a' }, deps())).ok).toBe(false)
    expect((await svc.addPhoto(asDb(db), SELLER.id, r.id, { kind: 'dial', path: `${SELLER.id}/other-listing/a.jpg`, sizeBytes: 1, sha256: 'a' }, deps())).ok).toBe(false)
  })
})

describe('the owner reviews', () => {
  it('sends it back with reasons, the seller fixes it and sends it again', async () => {
    const id = await submitted()
    expect((await svc.requestChanges(asDb(db), id, { reasons: [], note: '' }, deps())).ok).toBe(false)
    expect((await svc.requestChanges(asDb(db), id, { reasons: ['Wear photo is blurry'], note: 'Retake please' }, deps())).ok).toBe(true)
    expect(row(id)).toMatchObject({ status: 'needs_changes' })
    expect(String(row(id).review_note)).toContain('blurry')
    expect(sent.at(-1)!.html).toContain('Wear photo is blurry')
    expect((await svc.submitListing(asDb(db), SELLER.id, id, { terms: true, privacy: true }, deps())).ok).toBe(true)
    expect(row(id)).toMatchObject({ status: 'submitted', review_note: null })
    expect(tg.join()).toContain('Listing sent again')
  })
  it('rejects with a note', async () => {
    const id = await submitted()
    expect((await svc.rejectListing(asDb(db), id, 'Not a Garmin', deps())).ok).toBe(true)
    expect(row(id).status).toBe('rejected')
    expect((await svc.rejectListing(asDb(db), id, 'again', deps())).ok).toBe(false)
  })
  it('approving puts it live in the shop once, with public photos only', async () => {
    const id = await submitted()
    const r = await svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps())
    expect(r).toMatchObject({ ok: true, productId: 100 })
    expect(row(id)).toMatchObject({ status: 'live', product_id: 100, list_price_egp: 36000 })
    const made = shop.created[0] as { p: { title: string; price_egp: number }; urls: string[] }
    expect(made.p).toMatchObject({ title: 'Garmin Forerunner 965', price_egp: 36000 })
    // the on-wrist proof and the serial photo are NEVER published
    expect(made.urls.join()).not.toContain('wear'); expect(made.urls.join()).not.toContain('caseback')
    expect(made.urls).toHaveLength(5)
    expect(sent.at(-1)!.subject).toContain('live')
  })
  it('tells the owner whether the "your watch is live" email was sent', async () => {
    const id = await submitted()
    const r = await svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps())
    expect(r).toMatchObject({ ok: true, emailed: true })
    const id2 = await submitted()
    const r2 = await svc.approveListing(asDb(db), id2, { listPriceEgp: 36000 }, deps({ email: async () => false }))
    expect(r2).toMatchObject({ ok: true, emailed: false }) // still live, but the owner is told the seller was not emailed
  })
  it('a double click or a second tab cannot create a second product', async () => {
    const id = await submitted()
    const [a, b] = await Promise.all([svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps()), svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps())])
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1)
    expect(shop.created).toHaveLength(1)
  })
  it('goes back to "under review" when the shop product cannot be created', async () => {
    const id = await submitted(); shop.failCreate = true
    const r = await svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps())
    expect(r.ok).toBe(false)
    expect(row(id)).toMatchObject({ status: 'submitted', product_id: null })
    shop.failCreate = false
    expect((await svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps())).ok).toBe(true)
  })
  it('does not go live when no photo can be prepared', async () => {
    const id = await submitted(); shop.failCopy = true
    expect((await svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps())).ok).toBe(false)
    expect(row(id).status).toBe('submitted'); expect(shop.created).toHaveLength(0)
  })
  it('only approves listings that are under review, at a sensible price', async () => {
    const draft = await draftWithPhotos()
    expect((await svc.approveListing(asDb(db), draft, { listPriceEgp: 36000 }, deps())).ok).toBe(false)
    const id = await submitted()
    expect((await svc.approveListing(asDb(db), id, { listPriceEgp: 5 }, deps())).ok).toBe(false)
  })
  it('flags the same serial or photo on another account', async () => {
    const a = await submitted()
    const b = await draftWithPhotos(OTHER)
    const first = await svc.duplicateFlags(asDb(db), row(b))
    expect(first.join(' ')).toContain('same serial number is on a listing from ANOTHER account')
    expect(first.join(' ')).toContain('same phone number')
    db.rows('seller_listing_photos').find((p) => p.listing_id === b)!.sha256 = `h-${a}-dial`
    db.rows('seller_listing_photos').find((p) => p.listing_id === b && p.kind === 'dial')!.sha256 = `h-${a}-dial`
    expect((await svc.duplicateFlags(asDb(db), row(b))).join(' ')).toContain('photo is identical')
  })
})

describe('commission is agreed AFTER the listing is live', () => {
  it('can only be proposed on a live listing, between 5% and 15%', async () => {
    const id = await submitted()
    expect((await svc.proposeCommission(asDb(db), id, 10, deps())).ok).toBe(false)
    await svc.approveListing(asDb(db), id, { listPriceEgp: 36000 }, deps())
    expect((await svc.proposeCommission(asDb(db), id, 4, deps())).ok).toBe(false)
    expect((await svc.proposeCommission(asDb(db), id, 16, deps())).ok).toBe(false)
    expect((await svc.proposeCommission(asDb(db), id, 10, deps())).ok).toBe(true)
    expect(sent.at(-1)!.html).toContain('32,400 EGP') // 36,000 less 10%
  })
  it('the seller agrees to exactly what was proposed, and a changed proposal cancels an earlier agreement', async () => {
    const id = await live()
    await svc.proposeCommission(asDb(db), id, 10, deps())
    expect((await svc.agreeCommission(asDb(db), OTHER.id, id, 10, deps())).ok).toBe(false)
    expect((await svc.agreeCommission(asDb(db), SELLER.id, id, 12, deps())).ok).toBe(false)
    expect((await svc.agreeCommission(asDb(db), SELLER.id, id, 10, deps())).ok).toBe(true)
    expect(row(id)).toMatchObject({ commission_pct: 10, commission_agreed_by: 'seller' })
    await svc.proposeCommission(asDb(db), id, 8, deps())
    expect(row(id).commission_agreed_at).toBeNull()
  })
  it('the owner can mark it agreed after a chat', async () => {
    const id = await live()
    expect((await svc.markCommissionAgreed(asDb(db), id, 12, 'agreed on WhatsApp', deps())).ok).toBe(true)
    expect(row(id)).toMatchObject({ commission_pct: 12, commission_agreed_by: 'admin' })
    expect((await svc.markCommissionAgreed(asDb(db), id, 20, '', deps())).ok).toBe(false)
  })
})

describe('buyer interest and introductions', () => {
  const ask = { name: 'Omar', phone: '01009998888', message: 'I can meet on Friday in Maadi and pay cash.' }
  it('tells the owner, and the seller WITHOUT any buyer detail', async () => {
    const id = await live()
    sent.length = 0
    expect((await svc.expressInterest(asDb(db), BUYER, 100, ask, deps())).ok).toBe(true)
    expect(tg.join()).toContain('Someone is interested')
    expect(tg.join()).toContain('01009998888')
    const mailToSeller = sent.find((m) => m.to === SELLER.email)!
    expect(mailToSeller.subject).toContain('Someone is interested')
    expect(mailToSeller.html).toContain('checking that the interest is real and serious')
    expect(mailToSeller.html).not.toContain('Omar'); expect(mailToSeller.html).not.toContain('01009998888')
    expect(row(id).last_interest_email_at).toBeTruthy()
  })
  it('emails the seller at most once a day, but counts every buyer', async () => {
    await live(); sent.length = 0
    await svc.expressInterest(asDb(db), BUYER, 100, ask, deps())
    await svc.expressInterest(asDb(db), OTHER, 100, ask, deps())
    expect(sent.filter((m) => m.to === SELLER.email)).toHaveLength(1)
    expect(db.rows('seller_interests')).toHaveLength(2)
    t0 = new Date('2026-12-11T11:00:00Z')
    await svc.expressInterest(asDb(db), { id: 'u4', email: 'x@y.com' }, 100, ask, deps())
    expect(sent.filter((m) => m.to === SELLER.email)).toHaveLength(2)
  })
  it('refuses the seller’s own watch, a second interest, a weak message and a watch that is not live', async () => {
    await live()
    expect((await svc.expressInterest(asDb(db), SELLER, 100, ask, deps())).ok).toBe(false)
    expect((await svc.expressInterest(asDb(db), BUYER, 100, { ...ask, message: 'hi' }, deps())).ok).toBe(false)
    expect((await svc.expressInterest(asDb(db), BUYER, 100, ask, deps())).ok).toBe(true)
    expect((await svc.expressInterest(asDb(db), BUYER, 100, ask, deps())).ok).toBe(false)
    expect((await svc.expressInterest(asDb(db), OTHER, 555, ask, deps())).ok).toBe(false)
  })
  it('still emails both sides when the shop hold fails, and records it', async () => {
    const id = await live(); await svc.markCommissionAgreed(asDb(db), id, 10, '', deps())
    await svc.expressInterest(asDb(db), BUYER, 100, ask, deps())
    sent.length = 0
    const r = await svc.introduce(asDb(db), db.rows('seller_interests')[0].id as string, 5, deps({ setProductStatus: async () => { throw new Error('db down') } }))
    expect(r.ok).toBe(true)
    expect(sent.map((m) => m.to).sort()).toEqual([BUYER.email, SELLER.email].sort())
    expect(db.rows('seller_listing_events').some((e) => e.action === 'hold_failed')).toBe(true)
  })
  it('introducing is blocked until the commission is agreed, then shares contacts both ways and holds the watch', async () => {
    const id = await live()
    await svc.expressInterest(asDb(db), BUYER, 100, ask, deps())
    const interestId = db.rows('seller_interests')[0].id as string
    const blocked = await svc.introduce(asDb(db), interestId, 5, deps())
    expect(blocked).toMatchObject({ ok: false }); expect((blocked as { message: string }).message).toContain('commission')
    await svc.markCommissionAgreed(asDb(db), id, 10, '', deps())
    sent.length = 0
    const r = await svc.introduce(asDb(db), interestId, 5, deps())
    expect(r.ok).toBe(true)
    const toSeller = sent.find((m) => m.to === SELLER.email)!, toBuyer = sent.find((m) => m.to === BUYER.email)!
    expect(toSeller.html).toContain('01009998888'); expect(toSeller.html).toContain('Omar')
    expect(toBuyer.html).toContain('+201001234567'); expect(toBuyer.html).toContain('Sara Ali')
    expect(db.rows('seller_interests')[0].status).toBe('introduced')
    expect(shop.status.at(-1)).toEqual([100, 'reserved', '2026-12-15T10:00:00.000Z'])
    expect(row(id).introduced_until).toBe('2026-12-15T10:00:00.000Z')
    expect((await svc.introduce(asDb(db), interestId, 5, deps())).ok).toBe(false) // only once
  })
  it('releasing the hold puts the watch back on sale and closes the introduction', async () => {
    const id = await live(); await svc.markCommissionAgreed(asDb(db), id, 10, '', deps())
    await svc.expressInterest(asDb(db), BUYER, 100, ask, deps())
    await svc.introduce(asDb(db), db.rows('seller_interests')[0].id as string, 5, deps())
    expect((await svc.releaseHold(asDb(db), id, deps())).ok).toBe(true)
    expect(shop.status.at(-1)).toEqual([100, 'available', null])
    expect(db.rows('seller_interests')[0].status).toBe('closed'); expect(row(id).introduced_until).toBeNull()
  })
})

describe('edits to a live listing need approval', () => {
  it('leave the shop untouched until the owner approves; rejecting discards them', async () => {
    const id = await live()
    expect((await svc.saveListing(asDb(db), SELLER.id, id, { ...FORM, description: 'changed' }, deps())).ok).toBe(false) // not the free-edit path
    const r = await svc.submitEdit(asDb(db), SELLER.id, id, { ...FORM, description: 'New description with more details about the watch, still no scratches.' }, deps())
    expect(r.ok).toBe(true)
    expect(shop.updated).toHaveLength(0)
    expect(String(row(id).description)).not.toContain('New description')
    expect(row(id).pending_changes).toBeTruthy()
    expect((await svc.rejectEdit(asDb(db), id, 'Too vague', deps())).ok).toBe(true)
    expect(row(id).pending_changes).toBeNull(); expect(shop.updated).toHaveLength(0)
    expect(sent.at(-1)!.subject).toContain('changes')
  })
  it('approving applies the new text, a new price, new photos and removed photos', async () => {
    const id = await live()
    await svc.submitEdit(asDb(db), SELLER.id, id, { ...FORM, description: 'New description with more details about the watch, still no scratches.' }, deps())
    const added = await svc.addPhoto(asDb(db), SELLER.id, id, { kind: 'clasp', path: `${SELLER.id}/${id}/new.jpg`, sizeBytes: 5, sha256: 'new' }, deps())
    expect(added.ok).toBe(true)
    expect(db.rows('seller_listing_photos').at(-1)!.pending).toBe(true)
    const side = db.rows('seller_listing_photos').find((p) => p.kind === 'side')!
    expect((await svc.removePhoto(asDb(db), SELLER.id, side.id as string, deps())).ok).toBe(true)
    expect(db.rows('seller_listing_photos').some((p) => p.id === side.id)).toBe(true) // still there until approved
    const r = await svc.approveEdit(asDb(db), id, { listPriceEgp: 33000 }, deps())
    expect(r.ok).toBe(true)
    expect(shop.updated.at(-1)).toMatchObject({ id: 100, patch: { price_egp: 33000 } })
    expect(String(row(id).description)).toContain('New description')
    expect(shop.added.at(-1)![0]).toContain('new.jpg')
    expect(shop.removedImgs).toHaveLength(1)
    expect(db.rows('seller_listing_photos').some((p) => p.id === side.id)).toBe(false)
    expect(db.rows('seller_listing_photos').every((p) => p.pending !== true)).toBe(true)
    expect(row(id).pending_changes).toBeNull()
  })
  it('a clearly lower price alerts the wishlist, at most once every 3 days', async () => {
    const id = await live(40000)
    await svc.submitEdit(asDb(db), SELLER.id, id, FORM, deps())
    await svc.approveEdit(asDb(db), id, { listPriceEgp: 36000 }, deps())
    expect(shop.alerts).toEqual([[100, 'Garmin Forerunner 965', 40000, 36000]])
    t0 = new Date('2026-12-11T10:00:00Z')
    await svc.submitEdit(asDb(db), SELLER.id, id, FORM, deps()); await svc.approveEdit(asDb(db), id, { listPriceEgp: 30000 }, deps())
    expect(shop.alerts).toHaveLength(1)
    t0 = new Date('2026-12-14T10:00:01Z')
    await svc.submitEdit(asDb(db), SELLER.id, id, FORM, deps()); await svc.approveEdit(asDb(db), id, { listPriceEgp: 27000 }, deps())
    expect(shop.alerts).toHaveLength(2)
  })
  it('a small change or a higher price sends no alert', async () => {
    const id = await live(40000)
    await svc.submitEdit(asDb(db), SELLER.id, id, FORM, deps()); await svc.approveEdit(asDb(db), id, { listPriceEgp: 39000 }, deps())
    await svc.submitEdit(asDb(db), SELLER.id, id, FORM, deps()); await svc.approveEdit(asDb(db), id, { listPriceEgp: 45000 }, deps())
    expect(shop.alerts).toHaveLength(0)
  })
})

describe('the sale', () => {
  it('if the shop cannot be updated, the listing stays live so the owner can press Confirm again', async () => {
    const id = await live()
    const r1 = await svc.confirmSold(asDb(db), id, { priceEgp: 35000 }, deps({ setProductStatus: async () => { throw new Error('db down') } })).catch(() => ({ ok: false }))
    expect(r1.ok).toBe(false)
    expect(row(id).status).toBe('live')
    expect((await svc.confirmSold(asDb(db), id, { priceEgp: 35000 }, deps())).ok).toBe(true)
    expect(row(id).status).toBe('sold')
  })
  it('the seller says it is sold, the owner confirms the real price, and the commission is worked out', async () => {
    const id = await live(); await svc.markCommissionAgreed(asDb(db), id, 10, '', deps())
    expect((await svc.claimSold(asDb(db), OTHER.id, id, 35000, deps())).ok).toBe(false)
    expect((await svc.claimSold(asDb(db), SELLER.id, id, 35000, deps())).ok).toBe(true)
    expect(row(id).status).toBe('live') // only the owner finishes a sale
    expect(tg.join()).toContain('says the watch is sold')
    expect((await svc.confirmSold(asDb(db), id, { priceEgp: 10 }, deps())).ok).toBe(false)
    const r = await svc.confirmSold(asDb(db), id, { priceEgp: 35000 }, deps())
    expect(r).toMatchObject({ ok: true, commissionEgp: 3500 })
    expect(row(id)).toMatchObject({ status: 'sold', sold_price_egp: 35000, commission_egp: 3500 })
    expect(shop.status.at(-1)).toEqual([100, 'sold', null])
    expect(sent.at(-1)!.html).toContain('3,500 EGP')
    expect((await svc.confirmSold(asDb(db), id, { priceEgp: 35000 }, deps())).ok).toBe(false)
  })
  it('without an agreed percentage the commission stays empty and the owner is told', async () => {
    const id = await live()
    expect(await svc.confirmSold(asDb(db), id, { priceEgp: 35000 }, deps())).toMatchObject({ ok: true, commissionEgp: null })
  })
  it('tracks whether the commission was collected', async () => {
    const id = await live(); await svc.markCommissionAgreed(asDb(db), id, 10, '', deps()); await svc.confirmSold(asDb(db), id, { priceEgp: 35000 }, deps())
    expect((await svc.setCommissionPaid(asDb(db), id, true, deps())).ok).toBe(true)
    expect(row(id).commission_paid_at).toBeTruthy()
    expect((await svc.setCommissionPaid(asDb(db), id, false, deps())).ok).toBe(true)
    expect(row(id).commission_paid_at).toBeNull()
  })
})

describe('withdrawing and deleting', () => {
  it('withdrawing a live listing hides the shop product', async () => {
    const id = await live()
    expect((await svc.withdrawListing(asDb(db), SELLER.id, id, deps())).ok).toBe(true)
    expect(row(id).status).toBe('withdrawn'); expect(shop.removed).toEqual([100])
  })
  it('the owner can delete everything, files included', async () => {
    const id = await live()
    const r = await svc.adminDelete(asDb(db), id, deps())
    expect(r).toMatchObject({ ok: true, shop: 'hidden' })
    expect(db.rows('seller_listings')).toHaveLength(0)
    expect(shop.deletedFiles).toHaveLength(7)
  })
})

describe('time: reminders, expiry and old drafts', () => {
  it('reminds after 60 days, expires 14 days later, and brings it back when confirmed', async () => {
    const id = await live()
    t0 = new Date('2027-02-01T10:00:00Z') // 53 days
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ reminded: 0, expired: 0 })
    t0 = new Date('2027-02-09T10:00:00Z') // 61 days
    sent.length = 0
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ reminded: 1, expired: 0 })
    expect(sent[0].subject).toContain('still available')
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ reminded: 0 }) // not again
    t0 = new Date('2027-02-24T10:00:00Z') // 15 days after the reminder
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ expired: 1 })
    expect(row(id).status).toBe('expired'); expect(shop.status.at(-1)).toEqual([100, 'out_of_stock', null])
    expect((await svc.confirmStillAvailable(asDb(db), SELLER.id, id, deps())).ok).toBe(true)
    expect(row(id).status).toBe('live'); expect(shop.status.at(-1)).toEqual([100, 'available', null])
  })
  it('confirming "still available" in time resets the clock', async () => {
    const id = await live()
    t0 = new Date('2027-02-09T10:00:00Z'); await svc.runMaintenance(asDb(db), deps())
    await svc.confirmStillAvailable(asDb(db), SELLER.id, id, deps())
    t0 = new Date('2027-02-24T10:00:00Z')
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ reminded: 0, expired: 0 })
    expect(row(id).status).toBe('live')
  })
  it('never reminds or expires a watch that is on hold for an introduction', async () => {
    const id = await live(); await svc.markCommissionAgreed(asDb(db), id, 10, '', deps())
    await svc.expressInterest(asDb(db), BUYER, 100, { name: 'Omar', phone: '01009998888', message: 'I can meet Friday and pay cash.' }, deps())
    t0 = new Date('2027-02-09T10:00:00Z')
    await svc.introduce(asDb(db), db.rows('seller_interests')[0].id as string, 7, deps())
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ reminded: 0, expired: 0 })
  })
  it('keeps a recent draft and deletes one nobody finished in 30 days, with its photos', async () => {
    const id = await draftWithPhotos()
    t0 = new Date('2026-12-25T10:00:00Z')
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ draftsDeleted: 0 })
    t0 = new Date('2027-01-12T10:00:00Z') // 33 days
    expect(await svc.runMaintenance(asDb(db), deps())).toMatchObject({ draftsDeleted: 1 })
    expect(db.rows('seller_listings').some((l) => l.id === id)).toBe(false)
    expect(shop.deletedFiles).toHaveLength(7)
  })
})
