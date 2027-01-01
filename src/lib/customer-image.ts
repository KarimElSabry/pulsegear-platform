// src/lib/customer-image.ts
// A photo, screenshot or shared post arrives as a link in the text field. This downloads it so the model can look at it. Never throws: null = could not be read.
import { allowedAudioUrl as allowedMediaUrl } from '@/lib/transcribe' // same rule for every media link: https, Meta / ManyChat hosts only

export type CustomerImage = { mediaType: string; data: string }
const MAX_BYTES = 3.5 * 1024 * 1024 // stays under the API's size limit once base64 encoded

export async function fetchCustomerImage(raw: string, f: typeof fetch = fetch): Promise<CustomerImage | null> {
  try {
    let url = allowedMediaUrl(raw)
    const signal = AbortSignal.timeout(2500) // ManyChat gives up after 10 seconds, the model needs most of them
    for (let hop = 0; url && hop < 2; hop++) {
      const res = await f(url, { redirect: 'manual', signal })
      if (res.status >= 300 && res.status < 400) { url = allowedMediaUrl(new URL(res.headers.get('location') ?? '', url).toString()); continue }
      const mediaType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
      if (!res.ok || !/^image\/(jpeg|png|webp|gif)$/.test(mediaType) || Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null
      const bytes = await res.arrayBuffer()
      return bytes.byteLength > MAX_BYTES ? null : { mediaType, data: Buffer.from(bytes).toString('base64') }
    }
    return null
  } catch { return null }
}
