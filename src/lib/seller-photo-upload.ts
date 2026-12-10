// src/lib/seller-photo-upload.ts
// Browser side of the seller photo upload. The photo is redrawn on a canvas at a sensible size and saved again as a JPEG, which
// (1) makes a 12 MB phone photo about 0.5 MB, so it uploads on a weak connection and fits the 4 MB limit, and
// (2) drops all camera, date and GPS location data before the photo leaves the phone. The server checks the file again.

import { MAX_PHOTO_BYTES } from '@/lib/seller-listings'

export const MAX_EDGE = 1800
export const JPEG_QUALITY = 0.85
export const SELLER_BUCKET = 'seller-submissions'

const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** The size after shrinking so the longest side is at most `max` (never enlarges). */
export function scaleDown(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 }
  const k = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * k), height: Math.round(height * k) }
}

/** null = fine, otherwise what to tell the seller. */
export function checkChosenPhoto(file: { name: string; size: number; type: string }): string | null {
  if (file.size === 0) return 'That file is empty.'
  if (file.size > 40_000_000) return 'That photo is very large (over 40 MB). Please pick another one.'
  const heic = /\.(heic|heif)$/i.test(file.name) || /heic|heif/i.test(file.type)
  if (heic) return 'This photo is in the iPhone HEIC format. Please choose a JPG or PNG (iPhone: Settings > Camera > Formats > Most Compatible), or take a screenshot of the photo.'
  if (file.type && !OK_TYPES.includes(file.type)) return 'Please choose a JPG, PNG or WebP photo.'
  return null
}

async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file) // also applies the photo's rotation
  const { width, height } = scaleDown(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', JPEG_QUALITY))
  if (!blob) throw new Error('encode')
  return blob
}

export type UploadResult = { ok: true; id: string; preview: string } | { ok: false; error: string }
type Storage = { from: (bucket: string) => { uploadToSignedUrl: (path: string, token: string, body: Blob, opts: { contentType: string }) => Promise<{ error: { message: string } | null }> } }

export async function uploadSellerPhoto(storage: Storage, listingId: string, kind: string, file: File): Promise<UploadResult> {
  const problem = checkChosenPhoto(file)
  if (problem) return { ok: false, error: problem }
  let blob: Blob
  try { blob = await toJpeg(file) } catch { return { ok: false, error: 'Your browser could not read this photo. Please choose a JPG or PNG.' } }
  if (blob.size > MAX_PHOTO_BYTES) return { ok: false, error: 'This photo is still too large after shrinking. Please choose another one.' }

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const json = (await res.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>
    return { ok: res.ok, json }
  }
  const slot = await post('/api/sell/upload-url', { listingId, kind })
  if (!slot.ok) return { ok: false, error: String(slot.json.error ?? 'Could not start the upload.') }
  const { path, token } = slot.json as unknown as { path: string; token: string }
  const up = await storage.from(SELLER_BUCKET).uploadToSignedUrl(path, token, blob, { contentType: 'image/jpeg' })
  if (up.error) return { ok: false, error: 'The upload failed. Check your connection and try again.' }
  const done = await post('/api/sell/photos', { listingId, kind, path })
  if (!done.ok) return { ok: false, error: String(done.json.error ?? 'Could not save the photo.') }
  return { ok: true, id: String(done.json.id), preview: URL.createObjectURL(blob) }
}
