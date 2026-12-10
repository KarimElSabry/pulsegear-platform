import { describe, expect, it } from 'vitest'
import { canMove, cleanInterest, cleanListingInput, commissionAt, findContactDetails, isPublicKind, missingPhotos, publicDescription, payoutAt, payoutRange, productTitle, suggestListPrice, validCommission } from '../seller-listings'

const DETAILS = { owner: 'second', boughtOn: '2024-03', usedMonths: 14, receipt: 'no', warranty: 'no', warrantyUntil: '', included: ['charger', 'box'], includedOther: '', scratches: 'light', scratchNotes: '', negotiable: 'some', batteryGpsHours: 30, batteryDays: 9, batteryHealth: 'good', problems: 'none', problemsText: '' }
const good = { details: DETAILS, brand: 'Garmin', model: 'Forerunner 965', serialNumber: '3AB123456', condition: 'Very good', description: 'Used for one season, no scratches on the screen, strap replaced once.', city: 'Maadi', region: 'Cairo', askingNetEgp: '30,000', contactName: 'Sara Ali', contactPhone: '+20 100 123 4567', year: 2023 }

describe('cleanListingInput', () => {
  it('accepts a complete form', () => {
    const r = cleanListingInput(good)
    expect(r.errors).toEqual({})
    expect(r.value).toMatchObject({ askingNetEgp: 30000, region: 'Cairo', year: 2023, contactPhone: '+201001234567' })
  })
  it('lists every missing field', () => {
    const r = cleanListingInput({})
    expect(Object.keys(r.errors).sort()).toEqual(['askingNetEgp', 'brand', 'city', 'condition', 'contactName', 'contactPhone', 'details.batteryHealth', 'details.boughtOn', 'details.negotiable', 'details.owner', 'details.problems', 'details.receipt', 'details.scratches', 'details.usedMonths', 'details.warranty', 'model', 'region', 'serialNumber'].sort())
  })
  it('refuses contact details in the description, title fields and city', () => {
    for (const bad of ['Call me on 01001234567 please, great watch in perfect state', 'whatsapp me for more photos of the watch and the box', 'mail sara@gmail.com for details of this watch please']) {
      expect(cleanListingInput({ ...good, description: bad }).errors.description).toMatch(/phone numbers|share contacts/)
    }
    expect(cleanListingInput({ ...good, brand: '@sara_watches' }).errors.brand).toBeTruthy()
  })
  it('ignores values it does not know', () => {
    const r = cleanListingInput({ ...good, condition: 'Mint', region: 'Atlantis', askingNetEgp: '12', year: 1850 })
    expect(r.errors.condition).toBeTruthy(); expect(r.errors.region).toBeTruthy(); expect(r.errors.askingNetEgp).toBeTruthy()
    expect(r.value.year).toBeNull()
  })
})

describe('findContactDetails', () => {
  it('finds phones in every common disguise', () => {
    for (const t of ['01001234567', '0100 123 4567', '+20-100-123-4567', '(010) 0123 4567', '٠١٠٠١٢٣٤٥٦٧', 'zero one zero 0100 1234 567']) expect(findContactDetails(t)).toContain('phone')
  })
  it('finds emails, links, handles and "message me" words', () => {
    expect(findContactDetails('sara@gmail.com')).toContain('email')
    expect(findContactDetails('sara (at) gmail (dot) com')).toContain('email')
    expect(findContactDetails('see instagram.com/sara')).toContain('link')
    expect(findContactDetails('wa.me/201001234567')).toContain('link')
    expect(findContactDetails('find me @sara_watches')).toContain('handle')
    expect(findContactDetails('كلمني واتس')).toContain('social')
  })
  it('does not flag prices, years, sizes or serial-like short numbers', () => {
    for (const t of ['Bought in 2023 for 25,000 EGP', 'Case 47 mm, 5ATM, 1.4 inch screen', 'Battery 14 days, 32 GB', 'ref 010-02638-00']) expect(findContactDetails(t)).toEqual([])
  })
})

describe('money', () => {
  it('suggests a clean list price from what the seller wants to receive', () => {
    expect(suggestListPrice(30000)).toBe(33350) // 30000 / 0.9 = 33333.3 -> next 50
    expect(suggestListPrice(0)).toBe(0)
  })
  it('works out the commission and the payout', () => {
    expect(commissionAt(40000, 10)).toBe(4000)
    expect(payoutAt(40000, 10)).toBe(36000)
    expect(payoutRange(40000)).toEqual({ min: 34000, max: 38000 })
  })
  it('only allows 5 to 15 percent', () => {
    expect([4.9, 5, 10, 15, 15.1, NaN, '10'].map(validCommission)).toEqual([false, true, true, true, false, false, false])
  })
  it('builds the shop title from brand and model', () => {
    expect(productTitle({ brand: 'Garmin', model: 'Fenix 7', referenceNo: 'x' })).toBe('Garmin Fenix 7')
  })
})

describe('status moves', () => {
  it('follows the flow and has no way back from a finished listing', () => {
    expect(canMove('draft', 'submitted')).toBe(true)
    expect(canMove('submitted', 'live')).toBe(true)
    expect(canMove('needs_changes', 'live')).toBe(false)
    expect(canMove('live', 'sold')).toBe(true)
    expect(canMove('sold', 'live')).toBe(false)
    expect(canMove('rejected', 'submitted')).toBe(false)
    expect(canMove('expired', 'live')).toBe(true)
  })
})

describe('the checklist', () => {
  it('needs every answer, and details where an answer says there is something to explain', () => {
    const e = cleanListingInput({ ...good, details: { ...DETAILS, scratches: 'deep', problems: 'major', warranty: 'yes', included: ['other'] } }).errors
    expect(Object.keys(e).sort()).toEqual(['details.includedOther', 'details.problemsText', 'details.scratchNotes', 'details.warrantyUntil'])
  })
  it('ignores impossible answers (future purchase, 900 months, unknown options)', () => {
    const d = cleanListingInput({ ...good, details: { ...DETAILS, boughtOn: '2999-01', usedMonths: 900, owner: 'ninth', included: ['charger', 'rocket'] } })
    expect(d.value.details.boughtOn).toBe(''); expect(d.value.details.usedMonths).toBeNull(); expect(d.value.details.owner).toBe(''); expect(d.value.details.included).toEqual(['charger'])
  })
  it('blocks phone numbers hidden in the notes', () => {
    expect(cleanListingInput({ ...good, details: { ...DETAILS, scratches: 'visible', scratchNotes: 'call 01001234567' } }).errors['details.scratchNotes']).toMatch(/phone numbers/)
  })
  it('works out box and papers from what is included', () => {
    const v = cleanListingInput({ ...good, details: { ...DETAILS, included: ['box'], receipt: 'yes' } }).value
    expect([v.hasBox, v.hasPapers]).toEqual([true, true])
  })
  it('asks for a scratch photo and a photo of the set when the answers need them', () => {
    const base = [{ kind: 'wear' }, { kind: 'dial' }, { kind: 'caseback' }, { kind: 'side' }, { kind: 'clasp' }]
    const m = missingPhotos(base, { scratches: 'light', included: ['charger'] }).join(' ')
    expect(m).toContain('scratches'); expect(m).toContain('everything that is included')
    expect(missingPhotos([...base, { kind: 'scratch' }, { kind: 'box_papers' }], { scratches: 'light', included: ['charger'] })).toEqual([])
    expect(missingPhotos(base, { scratches: 'none', included: [] })).toEqual([])
  })
  it('builds the public facts for buyers, without anything private', () => {
    const t = publicDescription({ description: 'Great watch.', details: DETAILS })
    expect(t).toContain('Owner: second owner'); expect(t).toContain('Bought: Mar 2024 · used for about 14 months'); expect(t).toContain('Included: watch, charging cable, original box')
    expect(t).toContain('Battery: good, about 30 h with GPS, about 9 days in normal use'); expect(t).toContain('Price: a little room'); expect(t.endsWith('Great watch.')).toBe(true)
  })
})

describe('photos', () => {
  it('needs the on-wrist proof, the front and the serial photo, and at least 4', () => {
    expect(missingPhotos([])).toHaveLength(4)
    const some = [{ kind: 'dial' }, { kind: 'side' }, { kind: 'clasp' }, { kind: 'other' }]
    expect(missingPhotos(some).join(' ')).toContain('On your wrist')
    const ok = [{ kind: 'wear' }, { kind: 'dial' }, { kind: 'caseback' }, { kind: 'side' }, { kind: 'clasp' }]
    expect(missingPhotos(ok)).toEqual([])
    expect(missingPhotos(ok.slice(0, 4)).join(' ')).toContain('at least 5')
    expect(missingPhotos([...ok, ...Array(9).fill({ kind: 'other' })]).join(' ')).toContain('no more than')
  })
  it('never publishes the on-wrist proof or the serial photo', () => {
    expect(isPublicKind('wear')).toBe(false); expect(isPublicKind('caseback')).toBe(false)
    expect(isPublicKind('dial')).toBe(true)
  })
})

describe('cleanInterest', () => {
  it('needs a name, a phone and a real message', () => {
    expect(cleanInterest({ name: 'Omar', phone: '01001234567', message: 'I can meet on Friday in Maadi, ready to pay cash.' }).ok).toBe(true)
    expect(cleanInterest({ name: 'Omar', phone: '12', message: 'I can meet on Friday in Maadi.' }).ok).toBe(false)
    expect(cleanInterest({ name: 'Omar', phone: '01001234567', message: 'hi' }).ok).toBe(false)
  })
})
