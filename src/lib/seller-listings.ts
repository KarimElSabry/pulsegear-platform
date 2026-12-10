// src/lib/seller-listings.ts
// "Sell your watch through Pulse Gear". PURE rules, no database: statuses, validation, price maths, the contact-detail
// blocker, the photo rules and the terms text. The database side is in seller-listing-service.ts.

import { cleanPhone } from '@/lib/checkout-core'
import { niceCeil } from '@/lib/repricing'
import { normalizeDigits } from '@/lib/digits'

// ───────── statuses ─────────
export const LISTING_STATUSES = ['draft', 'submitted', 'needs_changes', 'rejected', 'live', 'withdrawn', 'sold', 'expired'] as const
export type ListingStatus = (typeof LISTING_STATUSES)[number]

export const STATUS_LABEL: Record<ListingStatus, string> = {
  draft: 'Draft (not sent yet)',
  submitted: 'Under review',
  needs_changes: 'Needs changes',
  rejected: 'Not accepted',
  live: 'Live on the website',
  withdrawn: 'Withdrawn',
  sold: 'Sold',
  expired: 'Expired',
}

const MOVES: Record<ListingStatus, ListingStatus[]> = {
  draft: ['submitted', 'withdrawn'],
  submitted: ['needs_changes', 'rejected', 'live', 'withdrawn'],
  needs_changes: ['submitted', 'withdrawn'],
  rejected: [],
  live: ['sold', 'withdrawn', 'expired'],
  withdrawn: [],
  sold: [],
  expired: ['live'], // the seller can bring an expired listing back by confirming it is still available
}
export const canMove = (from: ListingStatus, to: ListingStatus) => MOVES[from]?.includes(to) ?? false
/** The seller may change the details freely while the listing is not live. */
export const SELLER_EDITABLE: ListingStatus[] = ['draft', 'submitted', 'needs_changes']
/** Open = not finished: counts against the per-seller limits. */
export const PENDING_STATUSES: ListingStatus[] = ['draft', 'submitted', 'needs_changes']

export const MAX_PENDING_PER_SELLER = 3
export const MAX_LIVE_PER_SELLER = 10
export const MIN_PHOTOS = 5
export const MAX_PHOTOS = 12
export const MAX_PHOTO_BYTES = 4_000_000
export const REMIND_AFTER_DAYS = 60
export const EXPIRE_AFTER_REMINDER_DAYS = 14
export const STALE_DRAFT_DAYS = 30
export const DEFAULT_HOLD_DAYS = 5

// ───────── the watch form ─────────
export const CONDITIONS = ['New with tags', 'New without tags', 'Very good', 'Good', 'Satisfactory'] as const
export const GOVERNORATES = [
  'Cairo', 'Giza', 'Alexandria', 'Qalyubia', 'Sharqia', 'Dakahlia', 'Gharbia', 'Monufia', 'Beheira', 'Kafr El Sheikh', 'Damietta', 'Port Said',
  'Ismailia', 'Suez', 'North Sinai', 'South Sinai', 'Red Sea', 'Fayoum', 'Beni Suef', 'Minya', 'Assiut', 'Sohag', 'Qena', 'Luxor', 'Aswan', 'New Valley', 'Matrouh',
] as const

export type ListingInput = {
  brand: string; model: string; referenceNo: string; serialNumber: string
  year: number | null; condition: string
  hasBox: boolean; hasPapers: boolean
  details: ListingDetails
  description: string
  city: string; region: string
  askingNetEgp: number | null
  contactName: string; contactPhone: string
}

export type RawListingInput = Partial<Record<keyof ListingInput, unknown>>

// ───────── the checklist every seller answers (so you review faster and buyers see the same facts on every watch) ─────────
export const OWNER_OPTIONS = [['first', 'I am the first owner (bought it new)'], ['second', 'Second owner'], ['third_plus', 'Third owner or more']] as const
export const SCRATCH_OPTIONS = [['none', 'No scratches'], ['light', 'Light marks, only seen up close'], ['visible', 'Visible scratches'], ['deep', 'Deep scratches or dents']] as const
export const BATTERY_OPTIONS = [['excellent', 'Excellent (like new)'], ['good', 'Good (normal for its age)'], ['reduced', 'Reduced (clearly shorter than new)'], ['poor', 'Poor (needs a new battery)']] as const
export const PROBLEM_OPTIONS = [['none', 'No problems'], ['minor', 'Minor (for example a loose button or an old strap)'], ['major', 'Something does not work properly']] as const
export const NEGOTIABLE_OPTIONS = [['firm', 'Firm price'], ['some', 'A little room'], ['open', 'Open to offers']] as const
export const INCLUDED_OPTIONS = [['charger', 'Charging cable'], ['box', 'Original box'], ['papers', 'Manual / papers'], ['protectors', 'Screen protectors'], ['straps', 'Extra straps'], ['other', 'Other accessories']] as const

export type ListingDetails = {
  owner: string; boughtOn: string; usedMonths: number | null
  receipt: string; warranty: string; warrantyUntil: string
  included: string[]; includedOther: string
  scratches: string; scratchNotes: string
  negotiable: string
  batteryGpsHours: number | null; batteryDays: number | null; batteryHealth: string
  problems: string; problemsText: string
}
export const EMPTY_DETAILS: ListingDetails = {
  owner: '', boughtOn: '', usedMonths: null, receipt: '', warranty: '', warrantyUntil: '', included: [], includedOther: '',
  scratches: '', scratchNotes: '', negotiable: '', batteryGpsHours: null, batteryDays: null, batteryHealth: '', problems: '', problemsText: '',
}
const pick = (opts: readonly (readonly [string, string])[], v: unknown) => (opts.some(([k]) => k === v) ? String(v) : '')
const ym = (v: unknown) => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v.trim()) ? v.trim() : '')

export function cleanDetails(rawIn: unknown, now: Date = new Date()): { value: ListingDetails; errors: Record<string, string> } {
  const raw = (rawIn && typeof rawIn === 'object' ? rawIn : {}) as Record<string, unknown>
  const errors: Record<string, string> = {}
  const num = (v: unknown, min: number, max: number) => { if (v === '' || v === null || v === undefined) return null; const n = Number(normalizeDigits(String(v)).replace(/,/g, '')); return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : null }
  const bought = ym(raw.boughtOn)
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const value: ListingDetails = {
    owner: pick(OWNER_OPTIONS, raw.owner),
    boughtOn: bought && bought >= '2005-01' && bought <= thisMonth ? bought : '',
    usedMonths: num(raw.usedMonths, 0, 240),
    receipt: raw.receipt === 'yes' || raw.receipt === 'no' ? String(raw.receipt) : '',
    warranty: ['yes', 'no', 'unknown'].includes(String(raw.warranty)) ? String(raw.warranty) : '',
    warrantyUntil: ym(raw.warrantyUntil),
    included: Array.isArray(raw.included) ? [...new Set(raw.included.map(String).filter((k) => INCLUDED_OPTIONS.some(([o]) => o === k)))] : [],
    includedOther: text(raw.includedOther, 120),
    scratches: pick(SCRATCH_OPTIONS, raw.scratches), scratchNotes: text(raw.scratchNotes, 200),
    negotiable: pick(NEGOTIABLE_OPTIONS, raw.negotiable),
    batteryGpsHours: num(raw.batteryGpsHours, 0.5, 400), batteryDays: num(raw.batteryDays, 0.5, 90),
    batteryHealth: pick(BATTERY_OPTIONS, raw.batteryHealth),
    problems: pick(PROBLEM_OPTIONS, raw.problems), problemsText: text(raw.problemsText, 300),
  }
  if (!value.owner) errors['details.owner'] = 'Tell us if you are the first owner.'
  if (!value.boughtOn) errors['details.boughtOn'] = 'Choose the month and year you bought it (your best guess is fine).'
  if (value.usedMonths === null) errors['details.usedMonths'] = 'How many months have you used it? (0 if never used)'
  if (!value.receipt) errors['details.receipt'] = 'Do you have the purchase receipt?'
  if (!value.warranty) errors['details.warranty'] = 'Is it still under warranty?'
  else if (value.warranty === 'yes' && !value.warrantyUntil) errors['details.warrantyUntil'] = 'Until which month does the warranty last?'
  if (!value.scratches) errors['details.scratches'] = 'Tell us about scratches.'
  else if (['visible', 'deep'].includes(value.scratches) && value.scratchNotes.length < 5) errors['details.scratchNotes'] = 'Say where the scratches are (screen, bezel, back, strap).'
  if (value.included.includes('other') && value.includedOther.length < 3) errors['details.includedOther'] = 'Say which other accessories are included.'
  if (!value.negotiable) errors['details.negotiable'] = 'Is the price firm or open to offers?'
  if (!value.batteryHealth) errors['details.batteryHealth'] = 'Tell us about the battery.'
  if (!value.problems) errors['details.problems'] = 'Does anything not work properly?'
  else if (value.problems !== 'none' && value.problemsText.length < 5) errors['details.problemsText'] = 'Describe the problem in a few words.'
  for (const f of ['includedOther', 'scratchNotes', 'problemsText'] as const) {
    if (!errors[`details.${f}`] && findContactDetails(value[f]).length > 0) errors[`details.${f}`] = 'Please do not write phone numbers, emails, links or social handles. We share contacts for you when a buyer is serious.'
  }
  return { value, errors }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthName = (v: string) => (v ? `${MONTHS[Number(v.slice(5)) - 1]} ${v.slice(0, 4)}` : '')
const label = (opts: readonly (readonly [string, string])[], k: string) => opts.find(([o]) => o === k)?.[1] ?? ''

/** The facts block shown to buyers on the shop page, built from the checklist, followed by the seller's own words. Nothing private is in it. */
export function publicDescription(l: { description?: unknown; details?: unknown }): string {
  const d = cleanDetails(l.details).value
  const lines: string[] = []
  if (d.owner) lines.push(`Owner: ${d.owner === 'first' ? 'first owner' : d.owner === 'second' ? 'second owner' : 'third owner or more'}`)
  if (d.boughtOn) lines.push(`Bought: ${monthName(d.boughtOn)}${d.usedMonths !== null ? ` · used for about ${d.usedMonths} month${d.usedMonths === 1 ? '' : 's'}` : ''}`)
  if (d.scratches) lines.push(`Scratches: ${label(SCRATCH_OPTIONS, d.scratches)}${d.scratchNotes ? ` (${d.scratchNotes})` : ''}`)
  const inc = ['watch', ...d.included.filter((k) => k !== 'other').map((k) => label(INCLUDED_OPTIONS, k).toLowerCase())]
  if (d.included.includes('other')) inc.push(d.includedOther ? d.includedOther : 'other accessories')
  lines.push(`Included: ${inc.join(', ')}`)
  if (d.receipt) lines.push(`Purchase receipt: ${d.receipt === 'yes' ? 'yes' : 'no'}`)
  if (d.warranty) lines.push(`Warranty: ${d.warranty === 'yes' ? `yes${d.warrantyUntil ? `, until ${monthName(d.warrantyUntil)}` : ''}` : d.warranty === 'no' ? 'no' : 'not sure'}`)
  if (d.batteryHealth) {
    const b = [d.batteryGpsHours !== null ? `about ${d.batteryGpsHours} h with GPS` : '', d.batteryDays !== null ? `about ${d.batteryDays} days in normal use` : ''].filter(Boolean)
    lines.push(`Battery: ${label(BATTERY_OPTIONS, d.batteryHealth).split(' (')[0].toLowerCase()}${b.length ? `, ${b.join(', ')}` : ''}`)
  }
  if (d.problems) lines.push(`Problems: ${d.problems === 'none' ? 'none known' : d.problemsText}`)
  if (d.negotiable) lines.push(`Price: ${label(NEGOTIABLE_OPTIONS, d.negotiable).toLowerCase()}`)
  const own = typeof l.description === 'string' ? l.description.trim() : ''
  return [lines.join('\n'), own].filter(Boolean).join('\n\n')
}


const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const longText = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '')

/** Turns what was typed into safe values. `errors` lists every field that is not acceptable yet (empty = ready to send). */
export function cleanListingInput(raw: RawListingInput): { value: ListingInput; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const num = (v: unknown) => { const n = Number(normalizeDigits(String(v ?? '')).replace(/,/g, '')); return Number.isFinite(n) ? n : null }
  const year = num(raw.year)
  const asking = num(raw.askingNetEgp)
  const phone = cleanPhone(raw.contactPhone)
  const det = cleanDetails(raw.details)
  Object.assign(errors, det.errors)
  const value: ListingInput = {
    brand: text(raw.brand, 60), model: text(raw.model, 80), referenceNo: text(raw.referenceNo, 40), serialNumber: text(raw.serialNumber, 40),
    year: year !== null && year >= 1990 && year <= new Date().getFullYear() + 1 ? Math.round(year) : null,
    condition: (CONDITIONS as readonly string[]).includes(String(raw.condition)) ? String(raw.condition) : '',
    hasBox: det.value.included.includes('box'),
    hasPapers: det.value.included.includes('papers') || det.value.receipt === 'yes',
    details: det.value,
    description: longText(raw.description, 1500),
    city: text(raw.city, 60),
    region: (GOVERNORATES as readonly string[]).includes(String(raw.region)) ? String(raw.region) : '',
    askingNetEgp: asking !== null && asking >= 500 && asking <= 5_000_000 ? Math.round(asking) : null,
    contactName: text(raw.contactName, 80), contactPhone: phone ?? '',
  }
  if (value.brand.length < 2) errors.brand = 'Write the brand (for example Garmin or Polar).'
  if (value.model.length < 2) errors.model = 'Write the model (for example Forerunner 965).'
  if (value.serialNumber.length < 4) errors.serialNumber = 'The serial number is needed to check the watch. It is never shown publicly.'
  if (!value.condition) errors.condition = 'Choose the condition.'
  if (value.city.length < 2) errors.city = 'Write your city.'
  if (!value.region) errors.region = 'Choose your governorate.'
  if (value.askingNetEgp === null) errors.askingNetEgp = 'Enter how much you want to receive (500 to 5,000,000 EGP).'
  if (value.contactName.length < 2) errors.contactName = 'Write your name.'
  if (!value.contactPhone) errors.contactPhone = 'Enter a phone number we can reach you on.'
  for (const field of ['brand', 'model', 'description', 'city'] as const) {
    if (!errors[field] && findContactDetails(value[field]).length > 0) {
      errors[field] = 'Please do not write phone numbers, emails, links or social handles here. We share contacts for you when a buyer is serious.'
    }
  }
  return { value, errors }
}

// ───────── contact details in free text (so nobody can skip the commission) ─────────
const PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: 'email', re: /[\w.+-]+\s?(@|\(at\)|\[at\])\s?[\w-]+\s?(\.|\(dot\))\s?\w{2,}/i },
  { kind: 'link', re: /(https?:\/\/|www\.|wa\.me\/|t\.me\/|instagram\.com|facebook\.com|fb\.me|bit\.ly|tiktok\.com|linktr\.ee)/i },
  { kind: 'handle', re: /(^|[\s(])@[a-z0-9_.]{3,}/i },
  { kind: 'social', re: /\b(whats\s?app|watsapp|telegram|insta(?:gram)?|snap(?:chat)?|dm me|call me|text me)\b/i },
  { kind: 'social', re: /(واتس|تليجرام|تيليجرام|انستا|سناب|كلمني|اتصل بي|رقمي)/ }, // Arabic: \b does not work with Arabic letters
]

/** What kinds of contact details a text contains: phone numbers (also written with spaces, dots, dashes or Arabic digits), emails, links, handles. */
export function findContactDetails(input: string): string[] {
  const found = new Set<string>()
  // Garmin-style part numbers (010-02638-00) are digits in dashes but are not phone numbers
  const t = normalizeDigits(input ?? '').replace(/\b\d{3}-\d{5}-\d{2}\b/g, ' ')
  for (const p of PATTERNS) if (p.re.test(t)) found.add(p.kind)
  // a phone number: 8 or more digits, possibly broken up by spaces, dots, dashes or brackets; short numbers like a year or a price do not count
  const runs = t.match(/\+?\d[\d\s().\-]{6,}\d/g) ?? []
  for (const r of runs) if (r.replace(/\D/g, '').length >= 9) found.add('phone')
  return [...found]
}

// ───────── prices and commission ─────────
export const COMMISSION_MIN = 5
export const COMMISSION_MAX = 15

export const validCommission = (pct: unknown): pct is number => typeof pct === 'number' && Number.isFinite(pct) && pct >= COMMISSION_MIN && pct <= COMMISSION_MAX

/** A starting point for the public price: what the seller wants to receive, plus a middle commission, rounded up to a clean number. */
export function suggestListPrice(netEgp: number, assumedPct = 10): number {
  if (!(netEgp > 0)) return 0
  return niceCeil(netEgp / (1 - assumedPct / 100))
}

/** What the seller receives after the commission. */
export const payoutAt = (priceEgp: number, pct: number) => Math.round(priceEgp * (1 - pct / 100))
export const commissionAt = (priceEgp: number, pct: number) => Math.round((priceEgp * pct) / 100)

/** What the seller can expect while the final commission is not agreed yet. */
export function payoutRange(priceEgp: number): { min: number; max: number } {
  return { min: payoutAt(priceEgp, COMMISSION_MAX), max: payoutAt(priceEgp, COMMISSION_MIN) }
}

/** The public title of the shop product. */
export const productTitle = (i: Pick<ListingInput, 'brand' | 'model' | 'referenceNo'>) => [i.brand, i.model].filter(Boolean).join(' ').slice(0, 120)

// ───────── photos ─────────
export const PHOTO_KINDS = ['wear', 'dial', 'caseback', 'side', 'clasp', 'box_papers', 'scratch', 'other'] as const
export type PhotoKind = (typeof PHOTO_KINDS)[number]

export const PHOTO_GUIDE: { kind: PhotoKind; title: string; hint: string; required: boolean }[] = [
  { kind: 'wear', title: 'On your wrist (proof)', hint: 'The watch worn on your wrist, with today’s date and “Pulse Gear” written on a paper next to it. This proves the watch is with you. It is never shown on the website.', required: true },
  { kind: 'dial', title: 'Front / screen', hint: 'The whole face, in good light, screen on.', required: true },
  { kind: 'caseback', title: 'Back with the serial number', hint: 'The caseback or the label where the serial number is readable. Not shown on the website.', required: true },
  { kind: 'side', title: 'Sides and buttons', hint: 'Both sides and the top and bottom, so buyers see the whole watch from different angles.', required: false },
  { kind: 'clasp', title: 'Strap and clasp', hint: 'The strap, the buckle and any wear on them.', required: false },
  { kind: 'box_papers', title: 'Everything included', hint: 'The full set laid out together: box, charger, extra straps, papers, screen protectors. Required if you include anything besides the watch.', required: false },
  { kind: 'scratch', title: 'Scratches and marks (close-up)', hint: 'A clear close-up of every scratch, dent or mark. Honest photos avoid arguments and sell faster. Required if you said there are scratches.', required: false },
  { kind: 'other', title: 'Anything else', hint: 'Scratches, accessories, a receipt (hide personal details).', required: false },
]
/** The on-wrist proof and the serial photo are private: they never become public shop photos. */
export const PRIVATE_KINDS: PhotoKind[] = ['wear', 'caseback']
export const isPublicKind = (k: string) => !PRIVATE_KINDS.includes(k as PhotoKind)

/** What is still missing before the listing can be sent: the three required photos and at least 4 photos. */
export function missingPhotos(photos: { kind: string }[], details?: Pick<ListingDetails, 'scratches' | 'included'> | null): string[] {
  const missing: string[] = []
  for (const g of PHOTO_GUIDE) if (g.required && !photos.some((p) => p.kind === g.kind)) missing.push(g.title)
  if (details && ['light', 'visible', 'deep'].includes(details.scratches) && !photos.some((p) => p.kind === 'scratch')) missing.push('a close-up photo of the scratches')
  if (details && details.included.length > 0 && !photos.some((p) => p.kind === 'box_papers')) missing.push('a photo of everything that is included')
  if (photos.length < MIN_PHOTOS) missing.push(`at least ${MIN_PHOTOS} photos in total (you have ${photos.length})`)
  if (photos.length > MAX_PHOTOS) missing.push(`no more than ${MAX_PHOTOS} photos`)
  return missing
}

// ───────── the terms the seller agrees to (a DRAFT: have a lawyer read it before you rely on it) ─────────
export const TERMS_VERSION = '2026-12-v1'
export const TERMS_EN = [
  'Pulse Gear Egypt lists my watch on its website and connects me with serious buyers. I am the owner of the watch and I am allowed to sell it.',
  'Pulse Gear Egypt charges a commission of 5% to 15% of the final selling price. The exact percentage is agreed with me after my listing is live and before any buyer contact is shared.',
  'The commission is due only if the watch is sold. It also applies if the watch is sold, within 30 days, to a buyer Pulse Gear introduced to me.',
  'Pulse Gear Egypt decides whether to publish my listing and may ask me to change it, refuse it or remove it. Any change I make to a live listing must be approved first.',
  'My phone number and email are kept private. Pulse Gear shares them only with a buyer whose interest Pulse Gear has confirmed, and the buyer’s details are shared with me.',
  'I will tell Pulse Gear as soon as the watch is sold, and I will not use my listing to avoid the commission.',
]
export const TERMS_AR = [
  'تعرض بالس جير مصر ساعتي على موقعها وتوصلني بمشترين جادّين. أنا مالك الساعة ومسموح لي ببيعها.',
  'تحصّل بالس جير مصر عمولة من 5% إلى 15% من سعر البيع النهائي. النسبة الدقيقة يتم الاتفاق عليها معي بعد نشر إعلاني وقبل مشاركة أي بيانات تواصل مع مشترٍ.',
  'العمولة مستحقة فقط إذا تم بيع الساعة. وتسري أيضاً إذا بيعت الساعة خلال 30 يوماً لمشترٍ عرّفتني عليه بالس جير.',
  'تقرر بالس جير مصر نشر إعلاني أو طلب تعديله أو رفضه أو إزالته. وأي تعديل أجريه على إعلان منشور يحتاج إلى موافقة مسبقة.',
  'رقم هاتفي وبريدي الإلكتروني يبقيان خاصين. تشاركهما بالس جير فقط مع مشترٍ أكدت جدّية اهتمامه، وتُشارَك بياناته معي.',
  'سأخبر بالس جير فور بيع الساعة، ولن أستخدم إعلاني لتفادي العمولة.',
]

// ───────── buyer interest ─────────
export function cleanInterest(raw: { name?: unknown; phone?: unknown; message?: unknown }): { ok: true; value: { name: string; phone: string; message: string } } | { ok: false; message: string } {
  const name = text(raw.name, 80)
  const phone = cleanPhone(raw.phone)
  const message = longText(raw.message, 400)
  if (name.length < 2) return { ok: false, message: 'Please write your name.' }
  if (!phone) return { ok: false, message: 'Please enter a phone number we can reach you on.' }
  if (message.length < 10) return { ok: false, message: 'Write a short message: when and where could you meet, and are you ready to buy?' }
  return { ok: true, value: { name, phone, message } }
}
