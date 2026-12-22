// src/lib/bot-feed.ts
// The live facts the Instagram sales agent needs: what is for sale now, at what price, and which campaigns are running.
// Public facts only (no cost, supplier or seller details). Make downloads this every day or week, so prices are never out of date.

import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { loadLiveSaleItems } from '@/lib/promotions-service'

export type BotFeed = {
  updated: string
  note: string
  campaigns: { name: string; ends: string | null }[]
  items: { id: number; title: string; brand: string; condition: string; priceEgp: number; salePriceEgp: number | null; clientListing: boolean; url: string }[]
}

export async function buildBotFeed(db: SupabaseClient, now = new Date()): Promise<BotFeed> {
  const { data: rows } = await db.from('products').select('id, title, brand, condition, price_egp, client_listing').eq('status', 'available').order('brand').order('title').limit(500)
  const sale = await loadLiveSaleItems(db, now).catch(() => [])
  const saleOf = new Map(sale.filter((s) => s.productId !== undefined).map((s) => [Number(s.productId), s.price]))
  const camps = new Map<string, string | null>()
  const { data: promos } = await db.from('promotions').select('name, starts_at, ends_at, is_active')
  for (const p of (promos as { name: string; starts_at: string | null; ends_at: string | null; is_active: boolean }[] | null) ?? []) {
    if (p.is_active && (!p.starts_at || new Date(p.starts_at) <= now) && (!p.ends_at || new Date(p.ends_at) > now)) camps.set(p.name, p.ends_at)
  }
  return {
    updated: now.toISOString(),
    note: 'Prices are in EGP, delivered to Egypt. Items are usually one-of-a-kind: a human confirms availability. Never offer a discount that is not listed here.',
    campaigns: [...camps].map(([name, ends]) => ({ name, ends })),
    items: ((rows as { id: number; title: string; brand: string | null; condition: string | null; price_egp: number; client_listing: boolean | null }[] | null) ?? []).map((r) => ({
      id: Number(r.id), title: r.title, brand: r.brand ?? '', condition: r.condition ?? '', priceEgp: Number(r.price_egp),
      salePriceEgp: saleOf.has(Number(r.id)) ? Number(saleOf.get(Number(r.id))) : null, clientListing: r.client_listing === true, url: `${SITE_URL}/products/${r.id}`,
    })),
  }
}
