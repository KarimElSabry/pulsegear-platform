import { describe, expect, it } from 'vitest'
import { hasMetadata, sniffImage, stripMetadata } from '../image-metadata'

const u = (...n: number[]) => new Uint8Array(n)
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length } return o }
const str = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)))
const seg = (marker: number, payload: Uint8Array) => cat(u(0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff), payload)

// a tiny JPEG: SOI, JFIF, an EXIF segment with a fake GPS payload, an XMP-like APP1, a comment, the picture data, EOI
const PIC = u(0x11, 0x22, 0x33, 0x44, 0x55)
const jpeg = () => cat(
  u(0xff, 0xd8), seg(0xe0, str('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
  seg(0xe1, cat(str('Exif\0\0'), str('GPSLatitude=30.04 GPSLongitude=31.23'))),
  seg(0xe1, str('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')),
  seg(0xfe, str('shot at my flat')),
  seg(0xdb, u(0, 1, 2, 3)),
  u(0xff, 0xda, 0x00, 0x04, 0x00, 0x00), PIC, u(0xff, 0xd9),
)

const crc = u(0, 0, 0, 0)
const png = (...chunks: [string, Uint8Array][]) => cat(u(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), ...chunks.map(([t, d]) => cat(u(0, 0, 0, d.length), str(t), d, crc)))
const webp = (chunks: [string, Uint8Array][]) => {
  const body = cat(...chunks.map(([t, d]) => cat(str(t), u(d.length & 0xff, d.length >> 8, 0, 0), d, d.length & 1 ? u(0) : u())))
  const size = body.length + 4
  return cat(str('RIFF'), u(size & 0xff, (size >> 8) & 0xff, 0, 0), str('WEBP'), body)
}
const asText = (b: Uint8Array) => [...b].map((c) => String.fromCharCode(c)).join('')

describe('stripMetadata', () => {
  it('removes EXIF/GPS, XMP and comments from a JPEG and keeps the picture', () => {
    const src = jpeg()
    expect(hasMetadata(src)).toBe(true)
    const r = stripMetadata(src)!
    expect(r.format).toBe('jpeg')
    expect(hasMetadata(r.bytes)).toBe(false)
    expect(asText(r.bytes)).not.toContain('GPSLatitude')
    expect(asText(r.bytes)).not.toContain('Exif')
    expect(asText(r.bytes)).not.toContain('shot at my flat')
    expect(asText(r.bytes)).toContain('JFIF')
    // picture data and the end marker are untouched
    expect([...r.bytes.slice(-(PIC.length + 2))]).toEqual([...PIC, 0xff, 0xd9])
    expect(sniffImage(r.bytes)).toBe('jpeg')
  })
  it('keeps the colour profile of a JPEG', () => {
    const icc = cat(u(0xff, 0xd8), seg(0xe2, cat(str('ICC_PROFILE\0'), u(1, 1, 9, 9))), u(0xff, 0xda, 0, 4, 0, 0), PIC, u(0xff, 0xd9))
    expect(asText(stripMetadata(icc)!.bytes)).toContain('ICC_PROFILE')
  })
  it('removes eXIf and text chunks from a PNG', () => {
    const src = png(['IHDR', u(0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0)], ['eXIf', str('GPS here')], ['tEXt', str('Comment\0private')], ['IDAT', PIC], ['IEND', u()])
    expect(hasMetadata(src)).toBe(true)
    const r = stripMetadata(src)!
    expect(hasMetadata(r.bytes)).toBe(false)
    expect(asText(r.bytes)).not.toContain('GPS here')
    expect(asText(r.bytes)).toContain('IDAT')
    expect(asText(r.bytes)).toContain('IEND')
  })
  it('removes EXIF and XMP from a WebP, clears the flags and fixes the size', () => {
    const vp8x = u(0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0)
    const src = webp([['VP8X', vp8x], ['EXIF', str('GPS here')], ['XMP ', str('<xmp/>')], ['VP8 ', PIC]])
    expect(hasMetadata(src)).toBe(true)
    const r = stripMetadata(src)!
    expect(hasMetadata(r.bytes)).toBe(false)
    expect(asText(r.bytes)).not.toContain('GPS here')
    expect(asText(r.bytes)).toContain('VP8 ')
    expect(r.bytes[20] & 0x0c).toBe(0) // VP8X flags: no EXIF, no XMP
    const riff = r.bytes[4] | (r.bytes[5] << 8) | (r.bytes[6] << 16) | (r.bytes[7] << 24)
    expect(riff).toBe(r.bytes.length - 8)
  })
  it('refuses anything that is not a readable JPEG, PNG or WebP', () => {
    expect(stripMetadata(str('GIF89a......................'))).toBeNull()
    expect(stripMetadata(str('%PDF-1.4 hello world'))).toBeNull()
    expect(stripMetadata(u(0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0, 0, 0, 0, 0, 0, 0))).toBeNull() // a segment longer than the file
    expect(stripMetadata(u())).toBeNull()
  })
})
