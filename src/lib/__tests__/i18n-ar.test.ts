import { describe, expect, it } from 'vitest'
import { AR, translateText } from '../i18n-ar'

describe('Arabic texts', () => {
  it('swaps a known text and keeps the spaces around it', () => {
    expect(translateText('  Add to cart ')).toBe('  ضيف للسلة ')
    expect(translateText('Add   to\n cart')).toBe('ضيف للسلة')
  })
  it('leaves unknown texts and empty text alone', () => {
    expect(translateText('Garmin Forerunner 965')).toBeNull()
    expect(translateText('   ')).toBeNull()
  })
  it('has an Arabic text for every entry', () => {
    for (const [en, ar] of Object.entries(AR)) expect(/[\u0600-\u06FF]/.test(ar), en).toBe(true)
  })
})
