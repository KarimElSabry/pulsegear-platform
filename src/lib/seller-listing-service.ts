// src/lib/seller-listing-service.ts
// The life of a seller listing: draft -> submitted -> (needs changes) -> live -> sold, buyer interest, introductions, edits that need
// approval, reminders. Every function takes the database and its outside helpers (shop products, files, email, Telegram) as
// arguments, so it can be tested. The rules themselves are in seller-listings.ts. Only server code (service role) calls this.

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  DEFAULT_HOLD_DAYS, EXPIRE_AFTER_REMINDER_DAYS, MAX_LIVE_PER_SELLER, MAX_PENDING_PER_SELLER, MAX_PHOTOS, PENDING_STATUSES, REMIND_AFTER_DAYS,
  SELLER_EDITABLE, STALE_DRAFT_DAYS, TERMS_VERSION, canMove, cleanInterest, cleanListingInput, commissionAt, isPublicKind, missingPhotos, publicDescription,
  productTitle, validCommission, type ListingInput, type ListingStatus, type RawListingInput,
} from '@/lib/seller-listings'
import * as mail from '@/lib/seller-emails'
import type { Mail } from '@/lib/seller-emails'

type Db = SupabaseClient
export type Row = Record<string, unknown>
export type Res<T extends object = object> = ({ ok: true } & T) | { ok: false; message: string }
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message })

export const PRIVATE_BUCKET = 'seller-submissions'
export const SHOP_CATEGORY = 'Fitness Watches'

export type Deps = {
  siteUrl: string
  now?: () => Date
  /** one email to one address; must never throw */
  email: (to: string | null | undefined, m: Mail) => Promise<unknown>
  /** a Telegram message to the owner; must never throw */
  notify: (html: string) => Promise<unknown>
  // the shop
  createProduct: (p: { title: string; description: string; brand: string; condition: string; price_egp: number }, imageUrls: string[]) => Promise<{ id: number; slug: string }>
  updateProduct: (id: number, patch: { title?: string; description?: string; brand?: string; condition?: string; price_egp?: number }) => Promise<void>
  setProductStatus: (id: number, status: 'available' | 'reserved' | 'sold' | 'out_of_stock', reservedUntil?: string | null) => Promise<void>
  removeProduct: (id: number) => Promise<'deleted' | 'hidden'>
  addProductImages: (productId: number, urls: string[]) => Promise<void>
  removeProductImages: (productId: number, urls: string[]) => Promise<void>
  /** copies a private photo into the shop WITHOUT location data and returns its public address (null if it could not) */
  copyPhotoToShop: (privatePath: string) => Promise<string | null>
  deletePrivateFiles: (paths: string[]) => Promise<void>
  /** emails the wishlist of a product about a lower price; returns how many were sent */
  priceDropAlert: (productId: number, title: string, oldPrice: number, newPrice: number) => Promise<number>
}
const clock = (d: Deps) => (d.now ? d.now() : new Date())
const iso = (d: Date) => d.toISOString()
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)
const days = (a: Date, b: Date) => (a.getTime() - b.getTime()) / 86_400_000
const egp = (n: unknown) => `${Math.round(Number(n)).toLocaleString('en-US')} EGP`
const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))

export async function logEvent(db: Db, listingId: string, actor: 'seller' | 'admin' | 'system' | 'buyer', action: string, note?: string | null): Promise<void> {
  try { await db.from('seller_listing_events').insert({ listing_id: listingId, actor, action, note: note ? note.slice(0, 500) : null }) } catch { /* the log must never block the action */ }
}

export const listingTitle = (l: Row) => productTitle({ brand: String(l.brand ?? ''), model: String(l.model ?? ''), referenceNo: String(l.reference_no ?? '') }) || 'your watch'

export async function loadListing(db: Db, id: string): Promise<Row | null> {
  const { data } = await db.from('seller_listings').select('*').eq('id', id).maybeSingle()
  return (data as Row) ?? null
}
/** The listing, only if it belongs to this user. Anything else looks like "not found". */
export async function ownListing(db: Db, userId: string, id: string): Promise<Row | null> {
  const l = await loadListing(db, id)
  return l && l.user_id === userId ? l : null
}
export async function loadPhotos(db: Db, listingId: string): Promise<Row[]> {
  const { data } = await db.from('seller_listing_photos').select('*').eq('listing_id', listingId).order('position', { ascending: true })
  return (data as Row[]) ?? []
}
export async function isBlocked(db: Db, userId: string): Promise<boolean> {
  const { data } = await db.from('seller_profiles').select('blocked').eq('user_id', userId).maybeSingle()
  return (data as Row | null)?.blocked === true
}

const toColumns = (v: ListingInput) => ({
  brand: v.brand || null, model: v.model || null, reference_no: v.referenceNo || null, serial_number: v.serialNumber || null, year: v.year,
  condition: v.condition || null, has_box: v.hasBox, has_papers: v.hasPapers, details: v.details, description: v.description || null,
  city: v.city || null, region: v.region || null, asking_net_egp: v.askingNetEgp, contact_name: v.contactName || null, contact_phone: v.contactPhone || null,
})
const fromRow = (l: Row): RawListingInput => ({
  brand: l.brand, model: l.model, referenceNo: l.reference_no, serialNumber: l.serial_number, year: l.year, condition: l.condition, hasBox: l.has_box, hasPapers: l.has_papers, details: l.details,
  description: l.description, city: l.city, region: l.region, askingNetEgp: l.asking_net_egp, contactName: l.contact_name, contactPhone: l.contact_phone,
})

// ───────── the seller: draft and send ─────────
export async function createListing(db: Db, seller: { id: string; email: string | null }, raw: RawListingInput, deps: Deps): Promise<Res<{ id: string }>> {
  if (await isBlocked(db, seller.id)) return fail('Your account cannot send listings. Please contact us.')
  const { data: mine } = await db.from('seller_listings').select('id, status').eq('user_id', seller.id)
  const rows = (mine as Row[]) ?? []
  if (rows.filter((r) => PENDING_STATUSES.includes(r.status as ListingStatus)).length >= MAX_PENDING_PER_SELLER) return fail(`You already have ${MAX_PENDING_PER_SELLER} listings that are not finished. Finish or withdraw one first.`)
  if (rows.filter((r) => r.status === 'live').length >= MAX_LIVE_PER_SELLER) return fail('You have reached the limit of live listings. Please contact us.')
  const { value } = cleanListingInput(raw)
  const now = iso(clock(deps))
  const { data, error } = await db.from('seller_listings').insert({ user_id: seller.id, status: 'draft', contact_email: seller.email, ...toColumns(value), created_at: now, updated_at: now }).select('id').single()
  if (error || !data) return fail('Listings are not available yet. Please try again later.')
  const id = (data as Row).id as string
  await logEvent(db, id, 'seller', 'created')
  return { ok: true, id }
}

/** Saves the form. Free while the listing is not live; a live listing is changed with submitEdit (needs approval). */
export async function saveListing(db: Db, userId: string, id: string, raw: RawListingInput, deps: Deps): Promise<Res> {
  const l = await ownListing(db, userId, id)
  if (!l) return fail('Listing not found.')
  if (!SELLER_EDITABLE.includes(l.status as ListingStatus)) return fail('This listing can no longer be edited here.')
  const { value } = cleanListingInput(raw)
  const patch: Row = { ...toColumns(value), updated_at: iso(clock(deps)) }
  if (l.status !== 'draft') patch.version = Number(l.version ?? 1) + 1
  await db.from('seller_listings').update(patch).eq('id', id).eq('user_id', userId)
  return { ok: true }
}

export async function addPhoto(db: Db, userId: string, listingId: string, photo: { kind: string; path: string; sizeBytes: number; sha256: string }, deps: Deps): Promise<Res<{ id: string }>> {
  const l = await ownListing(db, userId, listingId)
  if (!l) return fail('Listing not found.')
  if (['rejected', 'withdrawn', 'sold', 'expired'].includes(String(l.status))) return fail('This listing is closed.')
  if (!photo.path.startsWith(`${userId}/${listingId}/`)) return fail('That file does not belong to this listing.')
  const existing = await loadPhotos(db, listingId)
  if (existing.length >= MAX_PHOTOS) return fail(`At most ${MAX_PHOTOS} photos.`)
  const { data, error } = await db.from('seller_listing_photos').insert({
    listing_id: listingId, kind: photo.kind, path: photo.path, position: existing.length, size_bytes: photo.sizeBytes, sha256: photo.sha256, pending: l.status === 'live', created_at: iso(clock(deps)),
  }).select('id').single()
  if (error || !data) return fail('Could not save the photo.')
  return { ok: true, id: (data as Row).id as string }
}

export async function removePhoto(db: Db, userId: string, photoId: string, deps: Deps): Promise<Res> {
  const { data: p } = await db.from('seller_listing_photos').select('*').eq('id', photoId).maybeSingle()
  const photo = p as Row | null
  if (!photo) return fail('Photo not found.')
  const l = await ownListing(db, userId, String(photo.listing_id))
  if (!l) return fail('Photo not found.')
  if (l.status === 'live' && photo.pending !== true) {
    // a photo that is already in the shop leaves it only when the owner approves; remember the request
    const pc = (l.pending_changes as Row | null) ?? { fields: null, removePhotoIds: [] as string[] }
    const ids = new Set([...(((pc.removePhotoIds as string[]) ?? []))]); ids.add(photoId)
    await db.from('seller_listings').update({ pending_changes: { ...pc, requestedAt: iso(clock(deps)), removePhotoIds: [...ids] } }).eq('id', String(l.id))
    return { ok: true }
  }
  await db.from('seller_listing_photos').delete().eq('id', photoId)
  await deps.deletePrivateFiles([String(photo.path)])
  return { ok: true }
}

export async function submitListing(db: Db, userId: string, id: string, consent: { terms: boolean; privacy: boolean }, deps: Deps): Promise<Res> {
  const l = await ownListing(db, userId, id)
  if (!l) return fail('Listing not found.')
  if (await isBlocked(db, userId)) return fail('Your account cannot send listings. Please contact us.')
  if (l.status !== 'draft' && l.status !== 'needs_changes') return fail('This listing was already sent.')
  const { errors } = cleanListingInput(fromRow(l))
  const first = Object.values(errors)[0]
  if (first) return fail(first)
  const photos = await loadPhotos(db, id)
  const missing = missingPhotos(photos.map((p) => ({ kind: String(p.kind) })), cleanListingInput(fromRow(l)).value.details)
  if (missing.length) return fail(`Photos missing: ${missing.join('; ')}.`)
  if (!consent.terms || !consent.privacy) return fail('Please accept the terms and the privacy notice to send your listing.')
  const now = iso(clock(deps))
  const { data: hit } = await db.from('seller_listings').update({
    status: 'submitted', submitted_at: now, updated_at: now, terms_version: TERMS_VERSION, consented_at: now, version: Number(l.version ?? 1) + (l.status === 'needs_changes' ? 1 : 0), review_note: null,
  }).eq('id', id).eq('user_id', userId).in('status', ['draft', 'needs_changes']).select('id')
  if (!hit || (hit as Row[]).length !== 1) return fail('This listing was already sent.')
  await logEvent(db, id, 'seller', l.status === 'needs_changes' ? 'resubmitted' : 'submitted', `terms ${TERMS_VERSION}`)
  const title = listingTitle(l)
  await deps.notify(`🆕 <b>${l.status === 'needs_changes' ? 'Listing sent again' : 'New seller listing'}</b>\n${esc(title)} · wants ${esc(egp(l.asking_net_egp))}\n${esc(l.city)}, ${esc(l.region)}\nReview: Admin > Listings`)
  await deps.email(l.contact_email as string, mail.listingReceived(title, deps.siteUrl))
  return { ok: true }
}

export async function withdrawListing(db: Db, userId: string, id: string, deps: Deps): Promise<Res> {
  const l = await ownListing(db, userId, id)
  if (!l) return fail('Listing not found.')
  if (!canMove(l.status as ListingStatus, 'withdrawn')) return fail('This listing cannot be withdrawn.')
  const { data: hit } = await db.from('seller_listings').update({ status: 'withdrawn', updated_at: iso(clock(deps)), introduced_until: null }).eq('id', id).eq('status', l.status as string).select('id')
  if (!hit || (hit as Row[]).length !== 1) return fail('This listing changed. Reload and try again.')
  if (l.product_id) await deps.removeProduct(Number(l.product_id))
  await logEvent(db, id, 'seller', 'withdrawn')
  await deps.notify(`↩️ <b>Seller withdrew a listing</b>\n${esc(listingTitle(l))}`)
  return { ok: true }
}

// ───────── the owner: review ─────────
export async function requestChanges(db: Db, id: string, input: { reasons: string[]; note: string }, deps: Deps): Promise<Res> {
  const l = await loadListing(db, id)
  if (!l) return fail('Listing not found.')
  if (!canMove(l.status as ListingStatus, 'needs_changes')) return fail('Only a listing that is under review can be sent back.')
  const reasons = input.reasons.map((r) => r.trim()).filter(Boolean).slice(0, 12)
  const note = input.note.trim().slice(0, 500)
  if (reasons.length === 0 && !note) return fail('Choose at least one reason or write a note, so the seller knows what to fix.')
  const text = [...reasons, note].filter(Boolean).join(' · ')
  const { data: hit } = await db.from('seller_listings').update({ status: 'needs_changes', review_note: text.slice(0, 900), reviewed_at: iso(clock(deps)), updated_at: iso(clock(deps)) }).eq('id', id).eq('status', 'submitted').select('id')
  if (!hit || (hit as Row[]).length !== 1) return fail('Already handled. Reload the page.')
  await logEvent(db, id, 'admin', 'needs_changes', text)
  await deps.email(l.contact_email as string, mail.changesRequested(listingTitle(l), reasons, note, deps.siteUrl))
  return { ok: true }
}

export async function rejectListing(db: Db, id: string, note: string, deps: Deps): Promise<Res> {
  const l = await loadListing(db, id)
  if (!l) return fail('Listing not found.')
  if (!canMove(l.status as ListingStatus, 'rejected')) return fail('Only a listing that is under review can be rejected.')
  const { data: hit } = await db.from('seller_listings').update({ status: 'rejected', review_note: note.trim().slice(0, 500) || null, reviewed_at: iso(clock(deps)), updated_at: iso(clock(deps)) }).eq('id', id).eq('status', 'submitted').select('id')
  if (!hit || (hit as Row[]).length !== 1) return fail('Already handled. Reload the page.')
  await logEvent(db, id, 'admin', 'rejected', note)
  await deps.email(l.contact_email as string, mail.listingRejected(listingTitle(l), note.trim(), deps.siteUrl))
  return { ok: true }
}

/** Approve = the listing goes live in the shop at the price you set. The commission is agreed afterwards. */
export async function approveListing(db: Db, id: string, input: { listPriceEgp: number; adminNote?: string }, deps: Deps): Promise<Res<{ productId: number; slug: string; emailed: boolean }>> {
  const l = await loadListing(db, id)
  if (!l) return fail('Listing not found.')
  if (!(input.listPriceEgp >= 100 && input.listPriceEgp <= 5_000_000)) return fail('Enter the public price in EGP.')
  const now = iso(clock(deps))
  // claim it first, so a second click (or a second admin tab) cannot create a second product
  const { data: claimed } = await db.from('seller_listings').update({ status: 'live', list_price_egp: Math.round(input.listPriceEgp), live_at: now, last_confirmed_at: now, reviewed_at: now, review_note: null, updated_at: now, admin_note: input.adminNote?.trim() || (l.admin_note as string | null) || null }).eq('id', id).eq('status', 'submitted').select('id')
  if (!claimed || (claimed as Row[]).length !== 1) return fail('Already handled. Reload the page.')
  const revert = async (message: string) => { await db.from('seller_listings').update({ status: 'submitted', live_at: null, last_confirmed_at: null, product_id: null }).eq('id', id); return fail(message) }
  try {
    const photos = (await loadPhotos(db, id)).filter((p) => p.pending !== true && isPublicKind(String(p.kind)))
    const urls: string[] = []
    for (const p of photos) {
      const url = await deps.copyPhotoToShop(String(p.path))
      if (url) { urls.push(url); await db.from('seller_listing_photos').update({ public_url: url }).eq('id', p.id as string) }
    }
    if (urls.length === 0) return await revert('No public photo could be prepared. Check the photos and try again.')
    const product = await deps.createProduct({
      title: listingTitle(l), description: publicDescription(l), brand: String(l.brand ?? ''), condition: String(l.condition ?? ''), price_egp: Math.round(input.listPriceEgp),
    }, urls)
    await db.from('seller_listings').update({ product_id: product.id }).eq('id', id)
    await logEvent(db, id, 'admin', 'approved_live', `public price ${egp(input.listPriceEgp)}`)
    const sent = await deps.email(l.contact_email as string, mail.listingLive(listingTitle(l), Math.round(input.listPriceEgp), `${deps.siteUrl.replace(/\/$/, '')}/products/${product.id}`))
    const emailed = sent !== false // the email helper answers false when there is no address or Brevo refused
    if (!emailed) await logEvent(db, id, 'system', 'live_email_failed', 'the seller could not be emailed')
    return { ok: true, productId: product.id, slug: product.slug, emailed }
  } catch (err) {
    return await revert(err instanceof Error ? `Could not publish: ${err.message}` : 'Could not publish the listing.')
  }
}

// ───────── commission: agreed after the listing is live ─────────
export async function proposeCommission(db: Db, id: string, pct: number, deps: Deps): Promise<Res> {
  const l = await loadListing(db, id)
  if (!l) return fail('Listing not found.')
  if (l.status !== 'live') return fail('The commission is agreed once the listing is live.')
  if (!validCommission(pct)) return fail('The commission must be between 5% and 15%.')
  await db.from('seller_listings').update({ commission_pct: pct, commission_proposed_at: iso(clock(deps)), commission_agreed_at: null, commission_agreed_by: null, updated_at: iso(clock(deps)) }).eq('id', id).eq('status', 'live')
  await logEvent(db, id, 'admin', 'commission_proposed', `${pct}%`)
  await deps.email(l.contact_email as string, mail.commissionProposal(listingTitle(l), pct, Number(l.list_price_egp), deps.siteUrl))
  return { ok: true }
}

export async function agreeCommission(db: Db, userId: string, id: string, expectedPct: number, deps: Deps): Promise<Res> {
  const l = await ownListing(db, userId, id)
  if (!l) return fail('Listing not found.')
  if (l.status !== 'live' || l.commission_pct === null || l.commission_pct === undefined) return fail('There is no commission to agree to yet.')
  if (Number(l.commission_pct) !== expectedPct) return fail('The commission was changed. Reload the page and check it again.')
  if (l.commission_agreed_at) return { ok: true }
  const { data: hit } = await db.from('seller_listings').update({ commission_agreed_at: iso(clock(deps)), commission_agreed_by: 'seller', updated_at: iso(clock(deps)) }).eq('id', id).eq('commission_pct', expectedPct).select('id')
  if (!hit || (hit as Row[]).length !== 1) return fail('The commission was changed. Reload the page and check it again.')
  await logEvent(db, id, 'seller', 'commission_agreed', `${expectedPct}%`)
  await deps.notify(`✅ <b>Seller agreed the commission</b>\n${esc(listingTitle(l))} · ${expectedPct}%`)
  return { ok: true }
}

/** You agreed it by phone or chat: set the percentage and mark it agreed in one step. */
export async function markCommissionAgreed(db: Db, id: string, pct: number, note: string, deps: Deps): Promise<Res> {
  const l = await loadListing(db, id)
  if (!l) return fail('Listing not found.')
  if (l.status !== 'live') return fail('The commission is agreed once the listing is live.')
  if (!validCommission(pct)) return fail('The commission must be between 5% and 15%.')
  const now = iso(clock(deps))
  await db.from('seller_listings').update({ commission_pct: pct, commission_proposed_at: now, commission_agreed_at: now, commission_agreed_by: 'admin', updated_at: now }).eq('id', id).eq('status', 'live')
  await logEvent(db, id, 'admin', 'commission_marked_agreed', `${pct}%${note ? ` · ${note.slice(0, 200)}` : ''}`)
  return { ok: true }
}

// ───────── edits of a live listing wait for approval ─────────
export async function submitEdit(db: Db, userId: string, id: string, raw: RawListingInput, deps: Deps): Promise<Res> {
  const l = await ownListing(db, userId, id)
  if (!l) return fail('Listing not found.')
  if (l.status !== 'live') return fail('Only a live listing is changed this way.')
  const { value, errors } = cleanListingInput(raw)
  const first = Object.values(errors)[0]
  if (first) return fail(first)
  const prev = (l.pending_changes as Row | null) ?? {}
  await db.from('seller_listings').update({ pending_changes: { ...prev, fields: value, requestedAt: iso(clock(deps)) }, updated_at: iso(clock(deps)) }).eq('id', id).eq('status', 'live')
  await logEvent(db, id, 'seller', 'edit_submitted')
  await deps.notify(`✏️ <b>Seller edited a live listing</b>\n${esc(listingTitle(l))}\nApprove or reject: Admin > Listings`)
  return { ok: true }
}

export async function approveEdit(db: Db, id: string, input: { listPriceEgp?: number }, deps: Deps): Promise<Res> {
  const l = await loadListing(db, id)
  if (!l || l.status !== 'live' || !l.pending_changes) return fail('There is no change waiting.')
  const pc = l.pending_changes as { fields?: ListingInput | null; removePhotoIds?: string[] }
  const f = pc.fields ?? null
  const newPrice = input.listPriceEgp ? Math.round(input.listPriceEgp) : Number(l.list_price_egp)
  const productId = Number(l.product_id)
  const oldPrice = Number(l.list_price_egp)

  // new photos become public copies; removed photos leave the shop
  const photos = await loadPhotos(db, id)
  const adds = photos.filter((p) => p.pending === true)
  const removes = photos.filter((p) => (pc.removePhotoIds ?? []).includes(String(p.id)))
  const keepsPublic = photos.filter((p) => !removes.includes(p) && p.pending !== true && p.public_url).length
  if (keepsPublic + adds.filter((p) => isPublicKind(String(p.kind))).length === 0) return fail('The shop would be left without a public photo.')
  const addUrls: string[] = []
  for (const p of adds) {
    if (isPublicKind(String(p.kind))) {
      const url = await deps.copyPhotoToShop(String(p.path))
      if (url) { addUrls.push(url); await db.from('seller_listing_photos').update({ public_url: url }).eq('id', p.id as string) }
    }
  }
  const removeUrls = removes.map((p) => p.public_url as string | null).filter((u): u is string => !!u)
  if (addUrls.length) await deps.addProductImages(productId, addUrls)
  if (removeUrls.length) await deps.removeProductImages(productId, removeUrls)
  if (removes.length) { await db.from('seller_listing_photos').delete().in('id', removes.map((p) => p.id as string)); await deps.deletePrivateFiles(removes.map((p) => String(p.path))) }
  await db.from('seller_listing_photos').update({ pending: false }).eq('listing_id', id).eq('pending', true)

  const patch: Row = { pending_changes: null, version: Number(l.version ?? 1) + 1, updated_at: iso(clock(deps)), reviewed_at: iso(clock(deps)) }
  if (f) Object.assign(patch, toColumns(f))
  if (newPrice !== oldPrice) patch.list_price_egp = newPrice
  await db.from('seller_listings').update(patch).eq('id', id)
  const merged = { ...l, ...patch }
  await deps.updateProduct(productId, { title: listingTitle(merged), description: publicDescription(merged), brand: String(merged.brand ?? ''), condition: String(merged.condition ?? ''), price_egp: newPrice })
  await logEvent(db, id, 'admin', 'edit_approved', newPrice !== oldPrice ? `price ${egp(oldPrice)} -> ${egp(newPrice)}` : null)
  await deps.email(l.contact_email as string, mail.editApproved(listingTitle(merged), `${deps.siteUrl.replace(/\/$/, '')}/products/${productId}`))
  // a clearly lower price is worth telling the people who saved this watch (at most once every 3 days)
  const lastAlert = l.last_price_alert_at ? new Date(String(l.last_price_alert_at)) : null
  if (newPrice <= oldPrice * 0.95 && (!lastAlert || days(clock(deps), lastAlert) >= 3)) {
    try { await deps.priceDropAlert(productId, listingTitle(merged), oldPrice, newPrice) } catch { /* alerts never block the approval */ }
    await db.from('seller_listings').update({ last_price_alert_at: iso(clock(deps)) }).eq('id', id)
  }
  return { ok: true }
}

export async function rejectEdit(db: Db, id: string, note: string, deps: Deps): Promise<Res> {
  const l = await loadListing(db, id)
  if (!l || l.status !== 'live' || !l.pending_changes) return fail('There is no change waiting.')
  const pending = (await loadPhotos(db, id)).filter((p) => p.pending === true)
  if (pending.length) { await db.from('seller_listing_photos').delete().in('id', pending.map((p) => p.id as string)); await deps.deletePrivateFiles(pending.map((p) => String(p.path))) }
  await db.from('seller_listings').update({ pending_changes: null, updated_at: iso(clock(deps)) }).eq('id', id)
  await logEvent(db, id, 'admin', 'edit_rejected', note)
  await deps.email(l.contact_email as string, mail.editRejected(listingTitle(l), note.trim(), deps.siteUrl))
  return { ok: true }
}

// ───────── buyers ─────────
/** Finds the live listing behind a shop product (the shop never exposes the link). */
export async function listingForProduct(db: Db, productId: number): Promise<Row | null> {
  const { data } = await db.from('seller_listings').select('id, status, user_id, introduced_until, city, region').eq('product_id', productId).maybeSingle()
  return (data as Row) ?? null
}

export async function expressInterest(db: Db, buyer: { id: string; email: string | null }, productId: number, raw: { name?: unknown; phone?: unknown; message?: unknown }, deps: Deps): Promise<Res> {
  const l = await listingForProduct(db, productId)
  if (!l || l.status !== 'live') return fail('This watch is no longer available.')
  if (l.user_id === buyer.id) return fail('This is your own listing.')
  const c = cleanInterest(raw)
  if (!c.ok) return fail(c.message)
  const { data: dup } = await db.from('seller_interests').select('id').eq('listing_id', String(l.id)).eq('buyer_user_id', buyer.id).maybeSingle()
  if (dup) return fail('You already told us you are interested. We will contact you if the seller is available.')
  const { error } = await db.from('seller_interests').insert({ listing_id: l.id, status: 'new', buyer_user_id: buyer.id, buyer_name: c.value.name, buyer_phone: c.value.phone, buyer_email: buyer.email, message: c.value.message, created_at: iso(clock(deps)) })
  if (error) return fail('Could not save your interest. Please try again.')
  const full = (await loadListing(db, String(l.id)))!
  await logEvent(db, String(l.id), 'buyer', 'interested')
  await deps.notify(`🙋 <b>Someone is interested</b>\n${esc(listingTitle(full))} · ${esc(egp(full.list_price_egp))}\nBuyer: ${esc(c.value.name)} · ${esc(c.value.phone)}\n"${esc(c.value.message.slice(0, 200))}"\nCheck it is serious: Admin > Listings`)
  // the seller hears about it (without any buyer detail), at most once a day per listing
  const last = full.last_interest_email_at ? new Date(String(full.last_interest_email_at)) : null
  if (!last || days(clock(deps), last) >= 1) {
    await deps.email(full.contact_email as string, mail.someoneInterested(listingTitle(full), deps.siteUrl))
    await db.from('seller_listings').update({ last_interest_email_at: iso(clock(deps)) }).eq('id', String(l.id))
  }
  return { ok: true }
}

export async function introduce(db: Db, interestId: string, holdDays: number, deps: Deps): Promise<Res<{ until: string }>> {
  const { data: i } = await db.from('seller_interests').select('*').eq('id', interestId).maybeSingle()
  const interest = i as Row | null
  if (!interest) return fail('Interest not found.')
  if (interest.status !== 'new') return fail('This interest was already handled.')
  const l = await loadListing(db, String(interest.listing_id))
  if (!l || l.status !== 'live') return fail('The listing is no longer live.')
  if (!l.commission_agreed_at) return fail('Agree the commission with the seller first: contacts are shared only after that.')
  const days_ = Math.min(Math.max(Math.round(holdDays) || DEFAULT_HOLD_DAYS, 1), 14)
  const until = addDays(clock(deps), days_)
  const { data: hit } = await db.from('seller_interests').update({ status: 'introduced', introduced_at: iso(clock(deps)) }).eq('id', interestId).eq('status', 'new').select('id')
  if (!hit || (hit as Row[]).length !== 1) return fail('This interest was already handled.')
  const prevHold = l.introduced_until ? new Date(String(l.introduced_until)) : null
  const holdUntil = prevHold && prevHold > until ? prevHold : until
  await db.from('seller_listings').update({ introduced_until: iso(holdUntil), updated_at: iso(clock(deps)) }).eq('id', String(l.id))
  // the shop shows the watch as reserved until the hold ends (the daily release job puts it back on sale afterwards)
  // a failure here must not stop the introduction emails: the interest is already marked as introduced
  try { await deps.setProductStatus(Number(l.product_id), 'reserved', iso(holdUntil)) } catch { await logEvent(db, String(l.id), 'system', 'hold_failed', 'Could not put the shop product on hold: do it by hand') }
  const label = holdUntil.toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', year: 'numeric' })
  await deps.email(l.contact_email as string, mail.introductionToSeller(listingTitle(l), { name: String(interest.buyer_name), phone: String(interest.buyer_phone) }, label))
  await deps.email(interest.buyer_email as string, mail.introductionToBuyer(listingTitle(l), { name: String(l.contact_name), phone: String(l.contact_phone) }, label))
  await logEvent(db, String(l.id), 'admin', 'introduced', `${interest.buyer_name} · hold ${days_} days`)
  return { ok: true, until: iso(holdUntil) }
}

export async function declineInterest(db: Db, interestId: string, note: string, deps: Deps): Promise<Res> {
  const { data: i } = await db.from('seller_interests').select('*').eq('id', interestId).maybeSingle()
  const interest = i as Row | null
  if (!interest) return fail('Interest not found.')
  await db.from('seller_interests').update({ status: 'declined', admin_note: note.trim().slice(0, 300) || null }).eq('id', interestId).eq('status', 'new')
  await logEvent(db, String(interest.listing_id), 'admin', 'interest_declined', note)
  return { ok: true }
}

export async function releaseHold(db: Db, listingId: string, deps: Deps): Promise<Res> {
  const l = await loadListing(db, listingId)
  if (!l || l.status !== 'live') return fail('The listing is not live.')
  await db.from('seller_listings').update({ introduced_until: null, updated_at: iso(clock(deps)) }).eq('id', listingId)
  await db.from('seller_interests').update({ status: 'closed' }).eq('listing_id', listingId).eq('status', 'introduced')
  await deps.setProductStatus(Number(l.product_id), 'available', null)
  await logEvent(db, listingId, 'admin', 'hold_released')
  return { ok: true }
}

// ───────── the sale ─────────
export async function claimSold(db: Db, userId: string, id: string, price: number | null, deps: Deps): Promise<Res> {
  const l = await ownListing(db, userId, id)
  if (!l) return fail('Listing not found.')
  if (l.status !== 'live') return fail('Only a live listing can be marked as sold.')
  const claim = price !== null && Number.isFinite(price) && price > 0 ? Math.round(price) : null
  await db.from('seller_listings').update({ sold_claimed_at: iso(clock(deps)), sold_claim_price_egp: claim, updated_at: iso(clock(deps)) }).eq('id', id).eq('status', 'live')
  await logEvent(db, id, 'seller', 'sold_claimed', claim ? egp(claim) : null)
  await deps.notify(`💰 <b>Seller says the watch is sold</b>\n${esc(listingTitle(l))}${claim ? ` · for ${esc(egp(claim))}` : ''}\nConfirm the price: Admin > Listings`)
  return { ok: true }
}

export async function confirmSold(db: Db, id: string, input: { priceEgp: number }, deps: Deps): Promise<Res<{ commissionEgp: number | null }>> {
  const l = await loadListing(db, id)
  if (!l) return fail('Listing not found.')
  if (!canMove(l.status as ListingStatus, 'sold')) return fail('Only a live listing can be marked as sold.')
  const price = Math.round(input.priceEgp)
  if (!(price >= 100 && price <= 5_000_000)) return fail('Enter the final selling price in EGP.')
  const pct = l.commission_pct === null || l.commission_pct === undefined ? null : Number(l.commission_pct)
  const commission = pct !== null ? commissionAt(price, pct) : null
  const now = iso(clock(deps))
  // the shop first: if this fails nothing has changed and the owner can simply press the button again (setting "sold" twice is harmless)
  await deps.setProductStatus(Number(l.product_id), 'sold', null)
  const { data: hit } = await db.from('seller_listings').update({ status: 'sold', sold_at: now, sold_price_egp: price, commission_egp: commission, introduced_until: null, updated_at: now }).eq('id', id).eq('status', 'live').select('id')
  if (!hit || (hit as Row[]).length !== 1) return fail('Already handled. Reload the page.')
  await db.from('seller_interests').update({ status: 'closed' }).eq('listing_id', id).in('status', ['new', 'introduced'])
  await logEvent(db, id, 'admin', 'sold', `${egp(price)}${commission !== null ? ` · commission ${egp(commission)}` : ' · commission not set'}`)
  await deps.email(l.contact_email as string, mail.saleConfirmed(listingTitle(l), price, commission))
  return { ok: true, commissionEgp: commission }
}

export async function setCommissionPaid(db: Db, id: string, paid: boolean, deps: Deps): Promise<Res> {
  const l = await loadListing(db, id)
  if (!l || l.status !== 'sold') return fail('Only a sold listing has a commission to collect.')
  await db.from('seller_listings').update({ commission_paid_at: paid ? iso(clock(deps)) : null }).eq('id', id)
  await logEvent(db, id, 'admin', paid ? 'commission_paid' : 'commission_unpaid')
  return { ok: true }
}

// ───────── owner tools ─────────
export async function adminDelete(db: Db, id: string, deps: Deps): Promise<Res<{ shop: 'deleted' | 'hidden' | 'none' }>> {
  const l = await loadListing(db, id)
  if (!l) return fail('Listing not found.')
  let shop: 'deleted' | 'hidden' | 'none' = 'none'
  if (l.product_id) shop = await deps.removeProduct(Number(l.product_id))
  const photos = await loadPhotos(db, id)
  await deps.deletePrivateFiles(photos.map((p) => String(p.path)))
  await db.from('seller_listings').delete().eq('id', id)
  return { ok: true, shop }
}

export async function setSellerBlocked(db: Db, userId: string, blocked: boolean, reason: string, deps: Deps): Promise<Res> {
  const row = { user_id: userId, blocked, blocked_reason: blocked ? reason.trim().slice(0, 300) || null : null, updated_at: iso(clock(deps)) }
  const { data: hit } = await db.from('seller_profiles').update(row).eq('user_id', userId).select('user_id')
  if (!hit || (hit as Row[]).length === 0) await db.from('seller_profiles').insert(row)
  return { ok: true }
}
export async function setSellerNote(db: Db, userId: string, note: string, deps: Deps): Promise<Res> {
  const { data: hit } = await db.from('seller_profiles').update({ admin_note: note.trim().slice(0, 1000) || null, updated_at: iso(clock(deps)) }).eq('user_id', userId).select('user_id')
  if (!hit || (hit as Row[]).length === 0) await db.from('seller_profiles').insert({ user_id: userId, admin_note: note.trim().slice(0, 1000) || null, updated_at: iso(clock(deps)) })
  return { ok: true }
}

/** What looks suspicious about a listing: the same serial number or the same photo on another account. */
export async function duplicateFlags(db: Db, l: Row): Promise<string[]> {
  const flags: string[] = []
  const serial = String(l.serial_number ?? '').trim().toLowerCase()
  if (serial) {
    const { data } = await db.from('seller_listings').select('id, user_id').neq('id', String(l.id)).ilike('serial_number', serial.replace(/[%_\\]/g, '\\$&'))
    const same = (data as Row[]) ?? []
    if (same.some((o) => o.user_id !== l.user_id)) flags.push('The same serial number is on a listing from ANOTHER account.')
    else if (same.length) flags.push('The same serial number is on another listing from this seller.')
  }
  const mine = await loadPhotos(db, String(l.id))
  const hashes = mine.map((p) => p.sha256 as string).filter(Boolean)
  if (hashes.length) {
    const { data } = await db.from('seller_listing_photos').select('listing_id, sha256').in('sha256', hashes).neq('listing_id', String(l.id))
    if (((data as Row[]) ?? []).length) flags.push('A photo is identical to a photo on ANOTHER listing.')
  }
  if (l.contact_phone) {
    const { data } = await db.from('seller_listings').select('id, user_id').neq('id', String(l.id)).eq('contact_phone', String(l.contact_phone))
    if (((data as Row[]) ?? []).some((o) => o.user_id !== l.user_id)) flags.push('The same phone number is used by ANOTHER account.')
  }
  return flags
}

// ───────── time: "still available?" reminders, expiry, stale drafts ─────────
export async function confirmStillAvailable(db: Db, userId: string, id: string, deps: Deps): Promise<Res> {
  const l = await ownListing(db, userId, id)
  if (!l) return fail('Listing not found.')
  if (l.status !== 'live' && l.status !== 'expired') return fail('Only a live listing needs this.')
  const now = iso(clock(deps))
  await db.from('seller_listings').update({ status: 'live', last_confirmed_at: now, reminder_sent_at: null, updated_at: now }).eq('id', id)
  if (l.status === 'expired' && l.product_id) await deps.setProductStatus(Number(l.product_id), 'available', null)
  await logEvent(db, id, 'seller', 'still_available')
  return { ok: true }
}

export async function runMaintenance(db: Db, deps: Deps): Promise<{ reminded: number; expired: number; draftsDeleted: number }> {
  const now = clock(deps)
  const out = { reminded: 0, expired: 0, draftsDeleted: 0 }
  const { data: live } = await db.from('seller_listings').select('*').eq('status', 'live')
  for (const l of (live as Row[]) ?? []) {
    const confirmed = new Date(String(l.last_confirmed_at ?? l.live_at ?? l.created_at))
    const reminded = l.reminder_sent_at ? new Date(String(l.reminder_sent_at)) : null
    const onHold = l.introduced_until && new Date(String(l.introduced_until)) > now
    if (onHold) continue
    if (!reminded && days(now, confirmed) >= REMIND_AFTER_DAYS) {
      await db.from('seller_listings').update({ reminder_sent_at: iso(now) }).eq('id', l.id as string).eq('status', 'live')
      await deps.email(l.contact_email as string, mail.stillAvailable(listingTitle(l), deps.siteUrl))
      await logEvent(db, String(l.id), 'system', 'reminder_sent')
      out.reminded++
    } else if (reminded && days(now, reminded) >= EXPIRE_AFTER_REMINDER_DAYS && reminded > confirmed) {
      const { data: hit } = await db.from('seller_listings').update({ status: 'expired', updated_at: iso(now) }).eq('id', l.id as string).eq('status', 'live').select('id')
      if (hit && (hit as Row[]).length === 1) {
        if (l.product_id) await deps.setProductStatus(Number(l.product_id), 'out_of_stock', null)
        await deps.email(l.contact_email as string, mail.listingExpired(listingTitle(l), deps.siteUrl))
        await logEvent(db, String(l.id), 'system', 'expired')
        out.expired++
      }
    }
  }
  const { data: drafts } = await db.from('seller_listings').select('id, updated_at').eq('status', 'draft')
  for (const d of (drafts as Row[]) ?? []) {
    if (days(now, new Date(String(d.updated_at))) < STALE_DRAFT_DAYS) continue
    const photos = await loadPhotos(db, String(d.id))
    await deps.deletePrivateFiles(photos.map((p) => String(p.path)))
    await db.from('seller_listings').delete().eq('id', d.id as string).eq('status', 'draft')
    out.draftsDeleted++
  }
  return out
}

