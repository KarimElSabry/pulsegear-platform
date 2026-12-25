import { describe, expect, it } from 'vitest'
import { normalizeQuery, searchWords } from '../bot-search'

describe('bot search words', () => {
  it('turns Arabic spellings of brands and models into catalog words', () => {
    expect(searchWords('عندك ساعه اسمها ديسينت جي تو؟')).toEqual(['descent', 'g2'])
    expect(searchWords('عايز جارمن فورنر ٢٦٥')).toEqual(['garmin', 'forerunner', '265'])
  })
  it('ignores TM signs and filler, keeps English queries working', () => {
    expect(searchWords('Do you have Descent™ G2?')).toEqual(['descent', 'g2'])
    expect(normalizeQuery('بولار H10')).toBe('polar h10')
  })
})
