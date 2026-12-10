// src/app/api/sell/photos/route.ts
// After the browser uploaded a photo with the signed link, the seller calls this to ATTACH it to the listing. We read the file back and
// check what it really is (first bytes), its size and its hash; anything wrong is deleted from storage and refused.

import { createHash } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { requireConfirmedUser } from '@/lib/require-user'
import { rateLimit } from '@/lib/rate-limit'
import { sniffImage } from '@/lib/image-metadata'
import { PRIVATE_BUCKET, addPhoto } from '@/lib/seller-listing-service'
import { liveDeps } from '@/lib/seller-listing-deps'
import { MAX_PHOTO_BYTES, PHOTO_KINDS } from '@/lib/seller-listings'

export const dynamic = 'force-dynamic'
const err = (message: string, status: number) => NextResponse.json({ error: message }, { status })

export async function POST(req: Request) {
  const auth = await requireConfirmedUser()
  if (!auth.ok) return err(auth.message, auth.status)
  const { user } = auth
  if (!rateLimit(`sell-photo:${user.id}`, 60, 10 * 60_000)) return err('Too many uploads. Please wait a few minutes.', 429)

  let body: { listingId?: unknown; kind?: unknown; path?: unknown }
  try { body = await req.json() } catch { return err('Invalid request', 400) }
  const listingId = typeof body.listingId === 'string' ? body.listingId : ''
  const path = typeof body.path === 'string' ? body.path : ''
  const kind = typeof body.kind === 'string' && (PHOTO_KINDS as readonly string[]).includes(body.kind) ? body.kind : ''
  // the file must sit in THIS seller's folder for THIS listing
  if (!/^[0-9a-f-]{36}$/i.test(listingId) || !kind || !path.startsWith(`${user.id}/${listingId}/`) || path.includes('..')) return err('Invalid request', 400)

  const db = createAdminSupabaseClient()
  const { data: file, error } = await db.storage.from(PRIVATE_BUCKET).download(path)
  if (error || !file) return err('We could not find the uploaded photo. Please try again.', 404)
  const bytes = new Uint8Array(await file.arrayBuffer())
  // never delete a file that is already attached to a listing (someone repeating the request)
  const reject = async (message: string, status: number) => {
    const { data: used } = await db.from('seller_listing_photos').select('id').eq('path', path).limit(1)
    if (!used || used.length === 0) await db.storage.from(PRIVATE_BUCKET).remove([path])
    return err(message, status)
  }
  if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return reject('The photo is too large (4 MB at most).', 413)
  if (!sniffImage(bytes)) return reject('Please upload a JPG, PNG or WebP photo.', 415)

  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const r = await addPhoto(db, user.id, listingId, { kind, path, sizeBytes: bytes.length, sha256 }, liveDeps())
  if (!r.ok) return reject(r.message, 409)
  return NextResponse.json({ ok: true, id: r.id })
}
