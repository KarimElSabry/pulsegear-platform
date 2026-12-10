// src/lib/sell-session.ts
// Shared by the seller pages: who is looking, what to pre-fill, and the photos of a listing with short-lived links
// (the photos live in a private bucket, so only the owner of the listing gets a link, and it expires in an hour).

import { redirect } from 'next/navigation'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { currentUser, type SessionUser } from '@/lib/require-user'
import { PRIVATE_BUCKET, loadPhotos, ownListing, type Row } from '@/lib/seller-listing-service'
import type { RawListingInput } from '@/lib/seller-listings'

/** The signed-in user, or a redirect to log in and come back here. */
export async function userOrLogin(next: string): Promise<SessionUser> {
  const user = await currentUser()
  if (!user) redirect(`/auth/login?next=${encodeURIComponent(next)}`)
  return user
}

export async function profileDefaults(userId: string): Promise<{ name: string; phone: string }> {
  const { data } = await createAdminSupabaseClient().from('profiles').select('first_name, last_name, phone').eq('user_id', userId).maybeSingle()
  const p = (data as { first_name?: string; last_name?: string; phone?: string } | null) ?? {}
  return { name: [p.first_name, p.last_name].filter(Boolean).join(' '), phone: p.phone ?? '' }
}

export const formOf = (l: Row): RawListingInput => ({
  brand: l.brand, model: l.model, referenceNo: l.reference_no, serialNumber: l.serial_number, year: l.year, condition: l.condition, hasBox: l.has_box, hasPapers: l.has_papers, details: l.details,
  description: l.description, city: l.city, region: l.region, askingNetEgp: l.asking_net_egp, contactName: l.contact_name, contactPhone: l.contact_phone,
})

/** The photos of a listing with one-hour links, signed in one request. With `thumbOnly`, only one photo (the front, else the first) is signed. */
export async function photosWithLinks(listingId: string, thumbOnly = false): Promise<{ id: string; kind: string; url: string | null; pending: boolean }[]> {
  const db = createAdminSupabaseClient()
  let photos = await loadPhotos(db, listingId)
  if (thumbOnly && photos.length > 1) photos = [photos.find((p) => p.kind === 'dial') ?? photos[0]]
  if (photos.length === 0) return []
  const { data } = await db.storage.from(PRIVATE_BUCKET).createSignedUrls(photos.map((p) => String(p.path)), 3600)
  const urlOf = new Map((data ?? []).map((d) => [d.path, d.signedUrl]))
  return photos.map((p) => ({ id: String(p.id), kind: String(p.kind), url: urlOf.get(String(p.path)) ?? null, pending: p.pending === true }))
}

export { ownListing }
