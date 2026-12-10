// src/app/api/sell/upload-url/route.ts
// A signed-in seller asks for permission to upload ONE photo of their own listing. We hand out a one-time upload link into the
// PRIVATE bucket, under their own folder. The link does not enforce size or type, so /api/sell/photos checks the file afterwards.

import { randomUUID } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { requireConfirmedUser } from '@/lib/require-user'
import { rateLimit } from '@/lib/rate-limit'
import { clientIp } from '@/lib/checkout-http'
import { PRIVATE_BUCKET, loadPhotos, ownListing } from '@/lib/seller-listing-service'
import { MAX_PHOTOS, PHOTO_KINDS } from '@/lib/seller-listings'

export const dynamic = 'force-dynamic'
const err = (message: string, status: number) => NextResponse.json({ error: message }, { status })

export async function POST(req: Request) {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return err(auth.message, auth.status)
  const { user } = auth
  if (!rateLimit(`sell-upload:${user.id}`, 40, 10 * 60_000) || !rateLimit(`sell-upload-ip:${clientIp(req)}`, 80, 10 * 60_000)) return err('Too many uploads. Please wait a few minutes.', 429)

  let body: { listingId?: unknown; kind?: unknown }
  try { body = await req.json() } catch { return err('Invalid request', 400) }
  const listingId = typeof body.listingId === 'string' ? body.listingId : ''
  const kind = typeof body.kind === 'string' && (PHOTO_KINDS as readonly string[]).includes(body.kind) ? body.kind : ''
  if (!/^[0-9a-f-]{36}$/i.test(listingId) || !kind) return err('Invalid request', 400)

  const db = createAdminSupabaseClient()
  const listing = await ownListing(db, user.id, listingId)
  if (!listing) return err('Listing not found.', 404)
  if (['rejected', 'withdrawn', 'sold', 'expired'].includes(String(listing.status))) return err('This listing is closed.', 409)
  if ((await loadPhotos(db, listingId)).length >= MAX_PHOTOS) return err(`At most ${MAX_PHOTOS} photos.`, 409)

  const path = `${user.id}/${listingId}/${kind}-${randomUUID()}.jpg`
  const { data, error } = await db.storage.from(PRIVATE_BUCKET).createSignedUploadUrl(path)
  if (error || !data) return err('Uploads are not available right now. Please try again later.', 500)
  return NextResponse.json({ path, token: data.token })
}
