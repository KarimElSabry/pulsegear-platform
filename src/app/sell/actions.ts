// src/app/sell/actions.ts
// Server actions for sellers and interested buyers. Every action first checks the signed-in user (confirmed email), and the service
// re-checks that the listing belongs to that user. Never trusts an id from the browser on its own.

'use server'

import { revalidatePath } from 'next/cache'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { requireConfirmedUser } from '@/lib/require-user'
import { rateLimit } from '@/lib/rate-limit'
import { liveDeps } from '@/lib/seller-listing-deps'
import * as svc from '@/lib/seller-listing-service'
import type { RawListingInput } from '@/lib/seller-listings'

export type SellResult = { ok: boolean; message: string; id?: string }

const MAX_REASONABLE_FORM = 6000
const tooBig = (raw: unknown) => JSON.stringify(raw ?? {}).length > MAX_REASONABLE_FORM

function refresh(extra: string[] = []) {
  for (const p of ['/account/watches', '/admin/listings', ...extra]) revalidatePath(p)
}

/** Creates the draft (no id yet) or saves it. `hp` is a hidden field only robots fill in. */
export async function saveDraftAction(listingId: string | null, raw: RawListingInput, hp = ''): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  if (hp) return { ok: true, message: 'Saved.' } // a robot: pretend, store nothing
  if (tooBig(raw)) return { ok: false, message: 'The form is too long.' }
  if (!rateLimit(`sell-save:${auth.user.id}`, 60, 10 * 60_000)) return { ok: false, message: 'Too many saves. Please wait a few minutes.' }
  const db = createAdminSupabaseClient()
  const deps = liveDeps()
  if (!listingId) {
    const r = await svc.createListing(db, { id: auth.user.id, email: auth.user.email }, raw, deps)
    if (!r.ok) return r
    refresh()
    return { ok: true, message: 'Draft saved.', id: r.id }
  }
  const r = await svc.saveListing(db, auth.user.id, listingId, raw, deps)
  refresh()
  return r.ok ? { ok: true, message: 'Saved.', id: listingId } : r
}

export async function submitListingAction(listingId: string, consent: { terms: boolean; privacy: boolean }): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  if (!rateLimit(`sell-submit:${auth.user.id}`, 10, 60 * 60_000)) return { ok: false, message: 'Too many tries. Please wait a while.' }
  const r = await svc.submitListing(createAdminSupabaseClient(), auth.user.id, listingId, { terms: consent.terms === true, privacy: consent.privacy === true }, liveDeps())
  refresh()
  return r.ok ? { ok: true, message: 'Sent! We will review it and email you.' } : r
}

export async function removePhotoAction(photoId: string): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  const r = await svc.removePhoto(createAdminSupabaseClient(), auth.user.id, photoId, liveDeps())
  refresh()
  return r.ok ? { ok: true, message: 'Photo removed.' } : r
}

export async function withdrawListingAction(listingId: string): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  const r = await svc.withdrawListing(createAdminSupabaseClient(), auth.user.id, listingId, liveDeps())
  refresh(['/products', '/sold', '/'])
  return r.ok ? { ok: true, message: 'Listing withdrawn.' } : r
}

export async function submitEditAction(listingId: string, raw: RawListingInput): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  if (tooBig(raw)) return { ok: false, message: 'The form is too long.' }
  const r = await svc.submitEdit(createAdminSupabaseClient(), auth.user.id, listingId, raw, liveDeps())
  refresh()
  return r.ok ? { ok: true, message: 'Your changes were sent for approval. The website keeps showing the current version until we approve them.' } : r
}

export async function agreeCommissionAction(listingId: string, pct: number): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  const r = await svc.agreeCommission(createAdminSupabaseClient(), auth.user.id, listingId, Number(pct), liveDeps())
  refresh()
  return r.ok ? { ok: true, message: 'Thank you. The commission is agreed.' } : r
}

export async function claimSoldAction(listingId: string, price: string): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  const n = Number(String(price ?? '').replace(/,/g, ''))
  const r = await svc.claimSold(createAdminSupabaseClient(), auth.user.id, listingId, Number.isFinite(n) && n > 0 ? n : null, liveDeps())
  refresh()
  return r.ok ? { ok: true, message: 'Thank you! We will confirm the sale with you shortly.' } : r
}

export async function stillAvailableAction(listingId: string): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  const r = await svc.confirmStillAvailable(createAdminSupabaseClient(), auth.user.id, listingId, liveDeps())
  refresh(['/products', '/'])
  return r.ok ? { ok: true, message: 'Thank you, your listing stays live.' } : r
}

/** A logged-in buyer tells us they are interested in a marketplace watch (by its shop product id). */
export async function expressInterestAction(productId: number, input: { name: string; phone: string; message: string }, hp = ''): Promise<SellResult> {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return { ok: false, message: auth.message }
  if (hp) return { ok: true, message: 'Thank you!' }
  if (!Number.isInteger(productId) || productId <= 0) return { ok: false, message: 'Watch not found.' }
  if (tooBig(input)) return { ok: false, message: 'The message is too long.' }
  if (!rateLimit(`interest:${auth.user.id}`, 8, 60 * 60_000)) return { ok: false, message: 'Too many requests. Please wait a while.' }
  const r = await svc.expressInterest(createAdminSupabaseClient(), { id: auth.user.id, email: auth.user.email }, productId, input, liveDeps())
  return r.ok ? { ok: true, message: 'Thank you! We will check with the seller and contact you on the phone number you gave if it is still available.' } : r
}
