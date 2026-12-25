// src/lib/seller-emails.ts
// The emails of the seller marketplace. Pure: each function returns { subject, html }. Every piece of seller or buyer text goes through
// mailText (escaped, code-like text removed), because Brevo refuses emails that look like they contain code.

import { mailText, mailUrl } from '@/lib/campaign-email'
import { payoutAt, payoutRange } from '@/lib/seller-listings'

export type Mail = { subject: string; html: string }
const egp = (n: number) => `${Math.round(n).toLocaleString('en-US')} EGP`

export function layout(title: string, paragraphs: string[], cta?: { label: string; url: string }): string {
  const url = cta ? mailUrl(cta.url) : null
  return [
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111">',
    `<h2 style="margin:0 0 16px;font-size:20px">${mailText(title)}</h2>`,
    ...paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.5;font-size:15px">${p}</p>`),
    url ? `<p style="margin:22px 0"><a href="${url}" style="background:#dc2626;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold;font-size:14px">${mailText(cta!.label)}</a></p>` : '',
    '<p style="margin:26px 0 0;font-size:12px;color:#666">Pulse Gear Egypt</p>',
    '</div>',
  ].join('')
}

export const SITE = (siteUrl: string) => siteUrl.replace(/\/$/, '')
const watches = (siteUrl: string) => `${SITE(siteUrl)}/account/watches`

export function listingReceived(title: string, siteUrl: string): Mail {
  return { subject: 'We received your watch listing', html: layout('We received your listing', [
    `Thank you. Your <b>${mailText(title)}</b> is now under review. We check every listing by hand, usually within a day or two.`,
    'We will email you when it is live, or tell you exactly what to change.',
  ], { label: 'See my watches', url: watches(siteUrl) }) }
}

export function changesRequested(title: string, reasons: string[], note: string, siteUrl: string): Mail {
  return { subject: `Please update your listing: ${mailText(title).slice(0, 60)}`, html: layout('A few changes are needed', [
    `We looked at your <b>${mailText(title)}</b> and need a few things before we can publish it:`,
    reasons.length ? `<ul style="margin:0 0 14px 18px;padding:0">${reasons.map((r) => `<li>${mailText(r)}</li>`).join('')}</ul>` : '',
    note ? `Note from us: ${mailText(note)}` : '',
    'Open your listing, fix these points and send it again.',
  ].filter(Boolean), { label: 'Update my listing', url: watches(siteUrl) }) }
}

export function listingRejected(title: string, note: string, siteUrl: string): Mail {
  return { subject: 'About your watch listing', html: layout('We could not accept this listing', [
    `We are sorry, we cannot list your <b>${mailText(title)}</b> on the website.`,
    note ? `Reason: ${mailText(note)}` : '',
    'You are welcome to message us if you would like to talk about it.',
  ].filter(Boolean), { label: 'My watches', url: watches(siteUrl) }) }
}

export function listingLive(title: string, priceEgp: number, productUrl: string): Mail {
  const r = payoutRange(priceEgp)
  return { subject: 'Your watch is live on Pulse Gear', html: layout('Your watch is live', [
    `<b>${mailText(title)}</b> is now on the website at <b>${egp(priceEgp)}</b>.`,
    `Our commission is between 5% and 15% of the final price and we will agree the exact percentage with you soon, before any buyer contact is shared. For now you can expect to receive between ${egp(r.min)} and ${egp(r.max)}.`,
    'When someone is interested we will let you know, check that the interest is serious, and only then share the details.',
  ], { label: 'See your listing', url: productUrl }) }
}

export function commissionProposal(title: string, pct: number, priceEgp: number, siteUrl: string): Mail {
  return { subject: `Please confirm our commission for your ${mailText(title).slice(0, 50)}`, html: layout('Please confirm the commission', [
    `We propose a commission of <b>${pct}%</b> for your <b>${mailText(title)}</b>, listed at ${egp(priceEgp)}.`,
    `If it sells at this price you receive <b>${egp(payoutAt(priceEgp, pct))}</b>. The commission is only due if the watch is sold.`,
    'Open My watches and press Agree, or message us if you would like to talk about it. We can only share buyer details after you have agreed.',
  ], { label: 'Review and agree', url: watches(siteUrl) }) }
}

/** Sent to the seller when someone is interested. It never contains anything about the buyer. */
export function someoneInterested(title: string, siteUrl: string): Mail {
  return { subject: `Someone is interested in your ${mailText(title).slice(0, 50)}`, html: layout('Someone is interested in your watch', [
    `A buyer has shown interest in your <b>${mailText(title)}</b>.`,
    'Pulse Gear is now checking that the interest is real and serious. Once we confirm it, we will share the details with you and connect you with the buyer so you can agree on a meeting.',
    'You do not need to do anything now. Please keep an eye on your email and do not sell the watch elsewhere meanwhile without telling us.',
  ], { label: 'My watches', url: watches(siteUrl) }) }
}

export function introductionToSeller(title: string, buyer: { name: string; phone: string }, holdUntil: string): Mail {
  return { subject: `Buyer details for your ${mailText(title).slice(0, 50)}`, html: layout('We confirmed a serious buyer', [
    `We checked and this buyer is serious about your <b>${mailText(title)}</b>:`,
    `<b>${mailText(buyer.name)}</b> · ${mailText(buyer.phone)}`,
    `Please contact them to agree on a meeting. We are holding the listing for you until <b>${mailText(holdUntil)}</b>.`,
    safetyTips(),
    'Please tell us as soon as the watch is sold (or if the meeting does not lead to a sale). The agreed commission applies to this sale.',
  ]) }
}

export function introductionToBuyer(title: string, seller: { name: string; phone: string }, holdUntil: string): Mail {
  return { subject: `Seller details for ${mailText(title).slice(0, 60)}`, html: layout('Your interest is confirmed', [
    `Thank you for your interest in <b>${mailText(title)}</b>. Here are the seller’s details:`,
    `<b>${mailText(seller.name)}</b> · ${mailText(seller.phone)}`,
    `Please contact them to agree on a meeting. We are holding the watch for you until <b>${mailText(holdUntil)}</b>.`,
    safetyTips(),
    'Please tell us if you buy the watch, or if it does not work out, so we can release it for other buyers.',
  ]) }
}

function safetyTips(): string {
  return 'Safety: meet in a public place in daylight, check that the serial number on the watch matches the listing, test it, and only pay or hand over the watch when both of you are happy. If you pay by bank transfer, wait until the money has arrived before handing over.'
}

export function editApproved(title: string, productUrl: string): Mail {
  return { subject: 'Your changes are live', html: layout('Your changes are live', [`We approved the changes to <b>${mailText(title)}</b>.`], { label: 'See your listing', url: productUrl }) }
}

export function editRejected(title: string, note: string, siteUrl: string): Mail {
  return { subject: 'About your listing changes', html: layout('We could not approve your changes', [
    `We did not approve the changes you made to <b>${mailText(title)}</b>. The listing stays as it was.`,
    note ? `Reason: ${mailText(note)}` : '',
  ].filter(Boolean), { label: 'My watches', url: watches(siteUrl) }) }
}

export function stillAvailable(title: string, siteUrl: string): Mail {
  return { subject: `Is your ${mailText(title).slice(0, 50)} still available?`, html: layout('Is your watch still available?', [
    `Your <b>${mailText(title)}</b> has been on the website for a while.`,
    'Please open My watches and press <b>Still available</b>. If we do not hear from you in about two weeks, we will take the listing down so buyers are not disappointed. You can bring it back at any time.',
  ], { label: 'Confirm it is available', url: watches(siteUrl) }) }
}

export function listingExpired(title: string, siteUrl: string): Mail {
  return { subject: 'Your listing was taken down', html: layout('Your listing was taken down', [
    `We took <b>${mailText(title)}</b> off the website because we did not hear back about it. You can bring it back with one click if it is still available.`,
  ], { label: 'My watches', url: watches(siteUrl) }) }
}

export function saleConfirmed(title: string, soldPrice: number, commission: number | null): Mail {
  return { subject: 'Your watch is sold, thank you', html: layout('Congratulations, it is sold', [
    `We recorded the sale of <b>${mailText(title)}</b> for <b>${egp(soldPrice)}</b>.`,
    commission !== null ? `The commission is ${egp(commission)}. We will contact you about it.` : 'We will contact you about the commission.',
    'Thank you for selling through Pulse Gear Egypt.',
  ]) }
}

export function priceDropAlert(title: string, oldPrice: number, newPrice: number, productUrl: string): Mail {
  return { subject: `Price drop: ${mailText(title).slice(0, 60)}`, html: layout('A watch on your wishlist got cheaper', [
    `<b>${mailText(title)}</b> went from ${egp(oldPrice)} to <b>${egp(newPrice)}</b>.`,
  ], { label: 'See the watch', url: productUrl }) }
}
