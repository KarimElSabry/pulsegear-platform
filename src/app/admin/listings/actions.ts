// src/app/admin/listings/actions.ts
// The owner's controls over seller listings. Every action starts with assertAdmin().

'use server'

import { revalidatePath } from 'next/cache'
import { assertAdmin } from '@/lib/admin-auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { liveDeps } from '@/lib/seller-listing-deps'
import * as svc from '@/lib/seller-listing-service'

export interface ListingActionResult { ok: boolean; message: string }

const text = (f: FormData, k: string, max = 500) => (typeof f.get(k) === 'string' ? (f.get(k) as string).trim().slice(0, max) : '')
const num = (f: FormData, k: string) => { const n = Number(text(f, k, 20).replace(/,/g, '')); return Number.isFinite(n) ? n : NaN }
const id = (f: FormData, k = 'listing_id') => { const v = text(f, k, 64); return /^[0-9a-f-]{36}$/i.test(v) ? v : '' }

function refresh() {
  for (const p of ['/admin/listings', '/admin/listings/sellers', '/admin/listings/commissions', '/account/watches', '/products', '/sold', '/']) revalidatePath(p)
  revalidatePath('/products/[id]', 'page')
}
const done = (r: { ok: boolean } & ({ message?: string } | object), ok: string): ListingActionResult => {
  refresh()
  return r.ok ? { ok: true, message: ok } : { ok: false, message: (r as { message: string }).message }
}

export async function approveListingAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  const r = await svc.approveListing(createAdminSupabaseClient(), lid, { listPriceEgp: num(f, 'list_price'), adminNote: text(f, 'admin_note') }, liveDeps())
  const ok = r.ok && r.emailed
    ? 'Live on the website. The seller was emailed. Now agree the commission with the seller.'
    : 'Live on the website, BUT the seller email was NOT sent (no email address, or the email service refused it). Tell the seller yourself. Then agree the commission.'
  return done(r, ok)
}

export async function requestChangesAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  const reasons = f.getAll('reason').filter((v): v is string => typeof v === 'string')
  return done(await svc.requestChanges(createAdminSupabaseClient(), lid, { reasons, note: text(f, 'note') }, liveDeps()), 'Sent back to the seller by email.')
}

export async function rejectListingAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  return done(await svc.rejectListing(createAdminSupabaseClient(), lid, text(f, 'note'), liveDeps()), 'Rejected. The seller was told.')
}

export async function proposeCommissionAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  return done(await svc.proposeCommission(createAdminSupabaseClient(), lid, num(f, 'pct'), liveDeps()), 'Sent to the seller. They agree in My watches.')
}

export async function markCommissionAgreedAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  return done(await svc.markCommissionAgreed(createAdminSupabaseClient(), lid, num(f, 'pct'), text(f, 'note', 200), liveDeps()), 'Marked as agreed.')
}

export async function introduceAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const iid = id(f, 'interest_id'); if (!iid) return { ok: false, message: 'Missing interest.' }
  return done(await svc.introduce(createAdminSupabaseClient(), iid, num(f, 'hold_days'), liveDeps()), 'Contacts shared with both sides. The watch is on hold.')
}

export async function declineInterestAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const iid = id(f, 'interest_id'); if (!iid) return { ok: false, message: 'Missing interest.' }
  return done(await svc.declineInterest(createAdminSupabaseClient(), iid, text(f, 'note', 300), liveDeps()), 'Declined.')
}

export async function releaseHoldAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  return done(await svc.releaseHold(createAdminSupabaseClient(), lid, liveDeps()), 'Hold released. The watch is on sale again.')
}

export async function confirmSoldAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  const r = await svc.confirmSold(createAdminSupabaseClient(), lid, { priceEgp: num(f, 'price') }, liveDeps())
  refresh()
  if (!r.ok) return r
  return { ok: true, message: r.commissionEgp !== null ? `Sold. Commission: ${r.commissionEgp.toLocaleString('en-US')} EGP.` : 'Sold. The commission is not set yet: agree it with the seller.' }
}

export async function setCommissionPaidAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  return done(await svc.setCommissionPaid(createAdminSupabaseClient(), lid, f.get('paid') === '1', liveDeps()), 'Saved.')
}

export async function approveEditAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  const price = num(f, 'list_price')
  return done(await svc.approveEdit(createAdminSupabaseClient(), lid, { listPriceEgp: Number.isFinite(price) && price > 0 ? price : undefined }, liveDeps()), 'Changes are live.')
}

export async function rejectEditAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  return done(await svc.rejectEdit(createAdminSupabaseClient(), lid, text(f, 'note'), liveDeps()), 'Changes rejected. The listing stays as it was.')
}

export async function deleteListingAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const lid = id(f); if (!lid) return { ok: false, message: 'Missing listing.' }
  const r = await svc.adminDelete(createAdminSupabaseClient(), lid, liveDeps())
  refresh()
  if (!r.ok) return r
  return { ok: true, message: r.shop === 'hidden' ? 'Deleted. The shop product has orders, so it was hidden instead of removed.' : 'Deleted.' }
}

export async function setSellerBlockedAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const uid = id(f, 'user_id'); if (!uid) return { ok: false, message: 'Missing seller.' }
  return done(await svc.setSellerBlocked(createAdminSupabaseClient(), uid, f.get('blocked') === '1', text(f, 'reason', 300), liveDeps()), f.get('blocked') === '1' ? 'Seller blocked.' : 'Seller unblocked.')
}

export async function setSellerNoteAction(_prev: ListingActionResult | null, f: FormData): Promise<ListingActionResult> {
  await assertAdmin()
  const uid = id(f, 'user_id'); if (!uid) return { ok: false, message: 'Missing seller.' }
  return done(await svc.setSellerNote(createAdminSupabaseClient(), uid, text(f, 'note', 1000), liveDeps()), 'Note saved.')
}
