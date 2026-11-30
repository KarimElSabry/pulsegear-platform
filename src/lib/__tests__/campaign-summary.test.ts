import { describe, it, expect } from 'vitest'
import { barHeadline, bestPercent, campaignsKey, menuLabel } from '../campaign-summary'

const a = { id: 2, name: 'Early White Friday', maxPercent: 30 }
const b = { id: 1, name: 'Polar Week', maxPercent: 50 }
const c = { id: 3, name: 'A very long campaign name that overflows', maxPercent: 10 }

describe('campaign summary', () => {
  it('uses the name for one campaign', () => {
    expect(barHeadline([a])).toBe('Early White Friday')
    expect(menuLabel([a])).toBe('EARLY WHITE FRIDAY 🔥')
  })
  it('lists several campaigns', () => {
    expect(barHeadline([a, b])).toBe('2 campaigns live: Early White Friday, Polar Week')
    expect(menuLabel([a, b])).toBe('HOT DEALS 🔥')
  })
  it('shortens a long single name', () => {
    expect(menuLabel([c])).toBe('A VERY LONG CAMPAIGN NA… 🔥')
  })
  it('handles none', () => {
    expect(barHeadline([])).toBe('')
    expect(menuLabel([])).toBeNull()
    expect(bestPercent([])).toBe(0)
  })
  it('takes the best percent and a stable key', () => {
    expect(bestPercent([a, b, c])).toBe(50)
    expect(campaignsKey([a, b])).toBe('1,2')
    expect(campaignsKey([b, a])).toBe('1,2')
  })
})
