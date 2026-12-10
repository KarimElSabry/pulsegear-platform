import { describe, expect, it } from 'vitest'
import * as m from '../seller-emails'
import { looksLikeCode } from '../campaign-email'

const EVIL = '<img src=x onerror=alert(1)> javascript:alert(2) {{ x }}'
const SITE = 'https://pulsegear-platform.vercel.app/'
const all = () => [
  m.listingReceived(EVIL, SITE), m.changesRequested(EVIL, [EVIL, 'More photos'], EVIL, SITE), m.listingRejected(EVIL, EVIL, SITE),
  m.listingLive(EVIL, 40000, `${SITE}products/1`), m.commissionProposal(EVIL, 10, 40000, SITE), m.someoneInterested(EVIL, SITE),
  m.introductionToSeller(EVIL, { name: EVIL, phone: '+201001234567' }, '14 Dec'), m.introductionToBuyer(EVIL, { name: EVIL, phone: '+201001234567' }, '14 Dec'),
  m.editApproved(EVIL, `${SITE}products/1`), m.editRejected(EVIL, EVIL, SITE), m.stillAvailable(EVIL, SITE), m.listingExpired(EVIL, SITE),
  m.saleConfirmed(EVIL, 40000, 4000), m.priceDropAlert(EVIL, 40000, 35000, `${SITE}products/1`),
]

describe('seller emails', () => {
  it('never let seller or buyer text through as code (Brevo refuses such emails)', () => {
    for (const mail of all()) {
      expect(mail.html).not.toMatch(/<img|<script/i)
      expect(mail.html).not.toMatch(/onerror\s*=/i)
      expect(mail.html).not.toMatch(/javascript:/i)
      expect(mail.html).not.toContain('{{')
      expect(mail.subject).not.toMatch(/[<>]/)
      expect(looksLikeCode(mail.subject)).toBe(false)
    }
  })
  it('tell a seller someone is interested without revealing anything about the buyer', () => {
    const mail = m.someoneInterested('Garmin Fenix 7', SITE)
    expect(mail.html).toContain('checking that the interest is real and serious')
    expect(mail.html).toContain('share the details')
    expect(mail.html).not.toMatch(/\+20|phone/i)
  })
  it('show the real payout, and the 5-15% range before the commission is agreed', () => {
    expect(m.commissionProposal('A', 10, 40000, SITE).html).toContain('36,000 EGP')
    const live = m.listingLive('A', 40000, `${SITE}p`).html
    expect(live).toContain('34,000 EGP'); expect(live).toContain('38,000 EGP')
  })
  it('link to My watches with one slash, and keep the safety tips in both introductions', () => {
    expect(m.listingReceived('A', SITE).html).toContain('href="https://pulsegear-platform.vercel.app/account/watches"')
    expect(m.introductionToSeller('A', { name: 'B', phone: '1' }, 'x').html).toContain('public place')
    expect(m.introductionToBuyer('A', { name: 'B', phone: '1' }, 'x').html).toContain('serial number')
  })
})
