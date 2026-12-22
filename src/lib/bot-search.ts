// src/lib/bot-search.ts

import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { posts, postHref } from '@/content/posts'

export type BotSearchResult = {
  query: string
  products: { id: number; title: string; brand: string; category: string; priceEgp: number; about: string; url: string }[]
  articles: { title: string; summary: string; url: string }[]
}

export const searchWords = (q: string): string[] =>
  [...new Set(q.toLowerCase().replace(/[^\p{L}\p{N}\s.+-]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2))].slice(0, 6)

export async function botSearch(db: SupabaseClient, q: string): Promise<BotSearchResult> {
  const words = searchWords(q)
  const query = q.slice(0, 120)
  if (!words.length) return { query, products: [], articles: [] }
  const hit = (text: string) => { const t = text.toLowerCase(); return words.every((w) => t.includes(w)) }

  const { data } = await db.from('products').select('id, title, brand, category, description, price_egp').eq('status', 'available').limit(500)
  const products = ((data as { id: number; title: string; brand: string | null; category: string | null; description: string | null; price_egp: number }[] | null) ?? [])
    .filter((p) => hit(`${p.title} ${p.brand ?? ''} ${p.category ?? ''} ${p.description ?? ''}`))
    .slice(0, 8)
    .map((p) => ({ id: Number(p.id), title: p.title, brand: p.brand ?? '', category: p.category ?? '', priceEgp: Number(p.price_egp), about: (p.description ?? '').slice(0, 500), url: `${SITE_URL}/products/${p.id}` }))

  const articles = posts.filter((a) => hit(`${a.title} ${a.titleAr ?? ''} ${a.excerpt}`)).slice(0, 4).map((a) => ({ title: a.title, summary: a.excerpt, url: `${SITE_URL}${postHref(a)}` }))
  return { query, products, articles }
}