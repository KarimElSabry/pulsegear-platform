import { describe, it, expect } from 'vitest'
import { safeNext } from '../safe-next'

describe('safeNext', () => {
  it('keeps normal site paths', () => {
    expect(safeNext('/products/12')).toBe('/products/12')
    expect(safeNext('/sell/new?x=1')).toBe('/sell/new?x=1')
  })
  it('refuses other websites and tricks', () => {
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', 'evil.com', '/a\nb', '/a\\b', '']) {
      expect(safeNext(bad)).toBe('/account')
    }
    expect(safeNext(null)).toBe('/account')
    expect(safeNext('/' + 'a'.repeat(400))).toBe('/account')
  })
})
