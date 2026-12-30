// src/lib/bot-context.ts
// Everything the Instagram agent needs for ONE customer message, in one call:
// a compact catalog with live prices, matches for what the customer asked about, and the order status when the message has an order ID and 4 digits.
// Public facts only. The catalog is one short line per watch to keep each AI reply cheap and fast.

import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { buildBotFeed } from '@/lib/bot-feed'
import { botSearch } from '@/lib/bot-search'
import { visible } from '@/lib/visible'
import type { TrackResult } from '@/app/track-order/actions'

const ORDER = /PG-[0-9A-F]{8}/i

export function pickOrderAndDigits(raw: string): { order: string; last4: string } | null {
  const text = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  const m = text.match(ORDER)
  if (!m) return null
  const d = text.replace(ORDER, ' ').match(/(?<!\d)\d{4}(?!\d)/)
  return d ? { order: m[0].toUpperCase(), last4: d[0] } : null
}

/** Watches listed by clients, public on /marketplace, so a seller who asks "where is my listing?" gets its link. Never recommended to buyers. */
async function clientListings(db: SupabaseClient): Promise<string> {
  const { data } = await db.from('products').select('*').eq('client_listing', true).order('id', { ascending: false }).limit(60)
  return (visible(data) as { id: number; title: string; status: string }[]).map((p) => `#${p.id} ${p.title} | ${p.status} | ${SITE_URL}/products/${p.id}`).join('\n')
}

export async function buildBotContext(db: SupabaseClient, text: string, track: (order: string, last4: string) => Promise<TrackResult>) {
  const message = text.slice(0, 600)
  const feed = await buildBotFeed(db)
  const clean = (t: string) => t.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim()
  const name = (i: { brand: string; title: string }) => { const t = clean(i.title); const b = clean(i.brand ?? ''); return b && !t.toLowerCase().startsWith(b.toLowerCase()) ? `${b} ${t}` : t }
  // client watches are listed on /marketplace and are never promoted by the agent
  const catalog = feed.items.filter((i) => !i.clientListing).map((i) => `#${i.id} ${name(i)} | ${i.condition || 'n/a'} | ${i.salePriceEgp !== null ? `SALE ${i.salePriceEgp} EGP (was ${i.priceEgp})` : `${i.priceEgp} EGP`}`).join('\n')
  const search = await botSearch(db, message)
  const ids = pickOrderAndDigits(message)
  let tracking: unknown = null
  if (ids) {
    const r = await track(ids.order, ids.last4)
    tracking = r.ok ? { found: true, order: r.order ?? null, orders: r.orders ?? null, pendingCheckout: r.checkout ?? null } : { found: false, message: r.message ?? 'Not found' }
  }
  return {
    note: feed.note,
    productUrl: `${SITE_URL}/products/<id>`,
    marketplaceUrl: `${SITE_URL}/marketplace`,
    sellUrl: `${SITE_URL}/sell`,
    campaigns: feed.campaigns,
    myWatchesUrl: `${SITE_URL}/account/watches`,
    clientListings: await clientListings(db),
    catalog,
    matches: { products: search.products, articles: search.articles },
    tracking,
  }
}
