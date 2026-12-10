// src/lib/image-metadata.ts
// Removes EXIF (camera, date, GPS location), XMP and IPTC data from a JPEG, PNG or WebP photo WITHOUT touching the picture itself.
// Pure bytes in, bytes out, no dependency. Anything that is not one of these three formats is refused (null).

export type ImageFormat = 'jpeg' | 'png' | 'webp'

export function sniffImage(b: Uint8Array): ImageFormat | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x)
  if (b.length < 12) return null
  if (at(0, 0xff, 0xd8, 0xff)) return 'jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'webp'
  return null
}

const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.slice(i, i + n))
const concat = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out }

function stripJpeg(b: Uint8Array): Uint8Array | null {
  const out: Uint8Array[] = [b.slice(0, 2)]
  let i = 2
  while (i < b.length) {
    if (b[i] !== 0xff) return null // not a marker: damaged file
    let marker = b[i + 1]
    while (marker === 0xff) { i++; marker = b[i + 1] } // fill bytes
    if (marker === 0xd9) { out.push(b.slice(i, i + 2)); return concat(out) }
    if (marker === 0xda) { out.push(b.slice(i)); return concat(out) } // start of the picture data: copy the rest as it is
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { out.push(b.slice(i, i + 2)); i += 2; continue }
    const len = (b[i + 2] << 8) | b[i + 3]
    if (len < 2 || i + 2 + len > b.length) return null
    const seg = b.slice(i, i + 2 + len)
    // keep what is needed to show the picture: JFIF header (APP0), the colour profile (APP2 "ICC_PROFILE"), Adobe colour flag (APP14), and every non-APP/COM segment
    const isApp = marker >= 0xe0 && marker <= 0xef
    const keep = !isApp && marker !== 0xfe
      ? true
      : marker === 0xe0 || marker === 0xee || (marker === 0xe2 && ascii(seg, 4, 11) === 'ICC_PROFILE')
    if (keep) out.push(seg)
    i += 2 + len
  }
  return null
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])
function stripPng(b: Uint8Array): Uint8Array | null {
  const out: Uint8Array[] = [b.slice(0, 8)]
  let i = 8
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
    const type = ascii(b, i + 4, 4)
    const end = i + 12 + len
    if (end > b.length) return null
    if (!PNG_DROP.has(type)) out.push(b.slice(i, end))
    i = end
    if (type === 'IEND') return concat(out)
  }
  return null
}

function stripWebp(b: Uint8Array): Uint8Array | null {
  const out: Uint8Array[] = []
  let i = 12
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4)
    const len = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)
    const padded = len + (len & 1)
    const end = i + 8 + padded
    if (len < 0 || end > b.length) return null
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = b.slice(i, end)
      if (type === 'VP8X' && chunk.length >= 9) chunk[8] &= ~(0x08 | 0x04) // clear the "has EXIF" and "has XMP" flags
      out.push(chunk)
    }
    i = end
  }
  const body = concat(out)
  const header = new Uint8Array(12)
  header.set(b.slice(0, 4), 0)
  const size = body.length + 4
  header[4] = size & 0xff; header[5] = (size >> 8) & 0xff; header[6] = (size >> 16) & 0xff; header[7] = (size >> 24) & 0xff
  header.set(b.slice(8, 12), 8)
  return concat([header, body])
}

/** The photo without any metadata, or null when the file is not a readable JPEG, PNG or WebP. */
export function stripMetadata(bytes: Uint8Array): { bytes: Uint8Array; format: ImageFormat } | null {
  const format = sniffImage(bytes)
  if (!format) return null
  const out = format === 'jpeg' ? stripJpeg(bytes) : format === 'png' ? stripPng(bytes) : stripWebp(bytes)
  return out ? { bytes: out, format } : null
}

/** True when the photo still carries EXIF/XMP/IPTC data (used to prove the stripping works, and to flag originals). */
export function hasMetadata(bytes: Uint8Array): boolean {
  const format = sniffImage(bytes)
  if (format === 'jpeg') {
    let i = 2
    while (i + 4 <= bytes.length && bytes[i] === 0xff) {
      const m = bytes[i + 1]
      if (m === 0xda || m === 0xd9) return false
      const len = (bytes[i + 2] << 8) | bytes[i + 3]
      if (m === 0xe1 || m === 0xed || m === 0xfe) return true
      i += 2 + len
    }
    return false
  }
  if (format === 'png') { let i = 8; while (i + 12 <= bytes.length) { const len = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0; if (PNG_DROP.has(ascii(bytes, i + 4, 4))) return true; i += 12 + len } return false }
  if (format === 'webp') { let i = 12; while (i + 8 <= bytes.length) { const t = ascii(bytes, i, 4); if (t === 'EXIF' || t === 'XMP ') return true; const len = bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24); i += 8 + len + (len & 1) } return false }
  return false
}
