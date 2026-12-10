import { describe, expect, it } from 'vitest'
import { checkChosenPhoto, scaleDown } from '../seller-photo-upload'

describe('scaleDown', () => {
  it('shrinks the longest side to 1800 and keeps the shape', () => {
    expect(scaleDown(4000, 3000)).toEqual({ width: 1800, height: 1350 })
    expect(scaleDown(3000, 4000)).toEqual({ width: 1350, height: 1800 })
  })
  it('never enlarges a small photo, and survives nonsense', () => {
    expect(scaleDown(800, 600)).toEqual({ width: 800, height: 600 })
    expect(scaleDown(0, 600)).toEqual({ width: 0, height: 0 })
    expect(scaleDown(NaN, 5)).toEqual({ width: 0, height: 0 })
  })
})

describe('checkChosenPhoto', () => {
  it('accepts phone photos and screenshots', () => {
    for (const f of [{ name: 'a.jpg', size: 5e6, type: 'image/jpeg' }, { name: 'a.png', size: 1e6, type: 'image/png' }, { name: 'a.webp', size: 1e6, type: 'image/webp' }, { name: 'IMG_1.JPG', size: 9e6, type: '' }]) expect(checkChosenPhoto(f)).toBeNull()
  })
  it('explains iPhone HEIC photos, and refuses other files', () => {
    expect(checkChosenPhoto({ name: 'IMG_1.HEIC', size: 3e6, type: 'image/heic' })).toContain('HEIC')
    expect(checkChosenPhoto({ name: 'x.heif', size: 3e6, type: '' })).toContain('HEIC')
    expect(checkChosenPhoto({ name: 'a.pdf', size: 3e6, type: 'application/pdf' })).toContain('JPG')
    expect(checkChosenPhoto({ name: 'a.gif', size: 3e6, type: 'image/gif' })).toContain('JPG')
    expect(checkChosenPhoto({ name: 'a.jpg', size: 0, type: 'image/jpeg' })).toContain('empty')
    expect(checkChosenPhoto({ name: 'a.jpg', size: 50e6, type: 'image/jpeg' })).toContain('very large')
  })
})
