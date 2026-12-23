// src/lib/bot-search.ts
// Lets the Instagram agent look something up when a customer asks something specific
// ("does it have GPS?", "which watch for swimming?"). Searches available products (title, brand, category, description) and blog articles.
// Public facts only. Matching is done in code (at least 60% of the useful words must appear), so the search text never reaches a database query.

import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { posts, postHref } from '@/content/posts'

export type BotSearchResult = {
  query: string
  products: { id: number; title: string; brand: string; category: string; priceEgp: number; about: string; url: string }[]
  articles: { title: string; summary: string; url: string }[]
}

const STOP = new Set(['the', 'and', 'for', 'with', 'you', 'have', 'has', 'does', 'do', 'is', 'are', 'can', 'any', 'how', 'much', 'what', 'which', 'this', 'that', 'your', 'got', 'please', 'hi', 'hello', 'want', 'need', 'looking', 'watch', 'watches'])
export const searchWords = (q: string): string[] =>
  [...new Set(q.toLowerCase().replace(/[^\p{L}\p{N}\s.+-]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w)))].slice(0, 6)

export async function botSearch(db: SupabaseClient, q: string): Promise<BotSearchResult> {
  const words = searchWords(q)
  const query = q.slice(0, 120)
  if (!words.length) return { query, products: [], articles: [] }
  // A text matches when at least 60% of the words appear in it; best matches first.
  const need = Math.ceil(words.length * 0.6)
  const score = (text: string) => { const t = text.toLowerCase(); return words.filter((w) => t.includes(w)).length }
  const hit = (text: string) => score(text) >= need

  const { data } = await db.from('products').select('id, title, brand, category, description, price_egp').eq('status', 'available').limit(500)
  const products = ((data as { id: number; title: string; brand: string | null; category: string | null; description: string | null; price_egp: number }[] | null) ?? [])
    .map((p) => ({ p, n: score(`${p.title} ${p.brand ?? ''} ${p.category ?? ''} ${p.description ?? ''}`) }))
    .filter((x) => x.n >= need)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8)
    .map((x) => x.p)
    .map((p) => ({ id: Number(p.id), title: p.title, brand: p.brand ?? '', category: p.category ?? '', priceEgp: Number(p.price_egp), about: (p.description ?? '').slice(0, 500), url: `${SITE_URL}/products/${p.id}` }))

  const articles = posts.filter((a) => hit(`${a.title} ${a.titleAr ?? ''} ${a.excerpt}`)).slice(0, 4).map((a) => ({ title: a.title, summary: a.excerpt, url: `${SITE_URL}${postHref(a)}` }))
  return { query, products, articles }
}
