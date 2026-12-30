// src/lib/bot-search.ts
// Lets the Instagram agent look something up when a customer asks something specific
// ("does it have GPS?", "which watch for swimming?"). Searches available products (title, brand, category, description) and blog articles.
// Public facts only. Matching is done in code (at least 60% of the useful words must appear), so the search text never reaches a database query.

import { visible } from '@/lib/visible'
import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { posts, postHref } from '@/content/posts'

export type BotSearchResult = {
  query: string
  products: { id: number; title: string; brand: string; category: string; priceEgp: number; about: string; url: string }[]
  articles: { title: string; summary: string; url: string }[]
}

const STOP = new Set(['the', 'and', 'for', 'with', 'you', 'have', 'has', 'does', 'do', 'is', 'are', 'can', 'any', 'how', 'much', 'what', 'which', 'this', 'that', 'your', 'got', 'please', 'hi', 'hello', 'want', 'need', 'looking', 'watch', 'watches', 'sell', 'selling', 'named', 'called', 'price',
  // common Egyptian Arabic filler words (written after normalisation: ة->ه, أإآ->ا, ى->ي)
  'عندك', 'عندكم', 'عندي', 'ساعه', 'ساعات', 'اسمها', 'اسمه', 'ايه', 'فيه', 'في', 'عايز', 'عايزه', 'عاوز', 'عاوزه', 'ها', 'بتبيعوا', 'بتبيعو', 'هل', 'ممكن', 'لو', 'سعر', 'سعرها', 'سعره', 'كام', 'بكام', 'من', 'علي', 'على', 'ده', 'دي', 'دا', 'انا', 'او', 'ولا', 'مع', 'يا', 'لي', 'ليا', 'عن', 'اللي', 'بس', 'كده', 'موجود', 'موجوده', 'متاح', 'متاحه', 'اريد', 'ابغي'])

// Customers often write brands and models in Arabic letters. These are the common ones; the catalog itself is always searched in English letters.
const ALIASES: [string, string][] = [
  ['جارمن', 'garmin'], ['جارمين', 'garmin'], ['بولار', 'polar'], ['كوروس', 'coros'], ['كوراس', 'coros'], ['سونتو', 'suunto'], ['سونتوو', 'suunto'], ['واهو', 'wahoo'], ['اميزفيت', 'amazfit'], ['امازفيت', 'amazfit'], ['فيتبيت', 'fitbit'], ['فيت بيت', 'fitbit'], ['ووب', 'whoop'], ['كوسبو', 'coospo'], ['سايكبلس', 'cycplus'],
  ['ديسينت', 'descent'], ['فورنر', 'forerunner'], ['فورارنر', 'forerunner'], ['فينكس', 'fenix'], ['فينيكس', 'fenix'], ['انستنكت', 'instinct'], ['فينو', 'venu'], ['فينيو', 'venu'], ['فيرتيكس', 'vertix'], ['فيرتكس', 'vertix'], ['بيسر', 'pacer'], ['بيس', 'pace'], ['ابكس', 'apex'], ['ادج', 'edge'], ['ايدج', 'edge'], ['فيفو', 'vivo'],
  ['جي تو', 'g2'], ['جي وان', 'g1'], ['جي ثري', 'g3'], ['اتش عشره', 'h10'], ['اتش 10', 'h10'],
  ['حزام نبض', 'strap'], ['حزام', 'strap'], ['سماعه', 'headphones'], ['ساعه جري', 'running'], ['جري', 'running'], ['سباحه', 'swim'], ['دراجه', 'cycling'], ['سياكل', 'cycling'], ['عجله', 'cycling'],
]

/** Lower-cases, drops symbols like TM, unifies Arabic letters and digits, and turns common Arabic spellings of brands and models into the English names used in the catalog. */
export function normalizeQuery(q: string): string {
  let t = q.toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s.+-]/gu, ' ')
  t = ` ${t.replace(/\s+/g, ' ')} `
  for (const [ar, en] of [...ALIASES].sort((a, b) => b[0].length - a[0].length)) {
    const key = ar.replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    t = t.split(` ${key} `).join(` ${en} `)
    t = t.split(` ${key} `).join(` ${en} `)
  }
  return t.trim()
}

export const searchWords = (q: string): string[] =>
  [...new Set(normalizeQuery(q).split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w)))].slice(0, 6)

export async function botSearch(db: SupabaseClient, q: string): Promise<BotSearchResult> {
  const words = searchWords(q)
  const query = q.slice(0, 120)
  if (!words.length) return { query, products: [], articles: [] }
  // A text matches when at least 60% of the words appear in it; best matches first.
  const need = Math.ceil(words.length * 0.6)
  const score = (text: string) => { const t = text.toLowerCase().replace(/[™®©]/g, ''); return words.filter((w) => t.includes(w)).length }
  const hit = (text: string) => score(text) >= need
  // "compare the 165 and the 265": a model number in the title is enough, whatever the other words are
  const numbers: string[] = normalizeQuery(q).match(/(?<!\d)\d{2,4}(?!\d)/g) ?? []
  const named = (title: string) => (title.match(/\d+/g) ?? []).some((n) => numbers.includes(n))

  const { data } = await db.from('products').select('*').eq('status', 'available').limit(500)
  const products = (visible(data) as { id: number; title: string; brand: string | null; category: string | null; description: string | null; price_egp: number; client_listing?: boolean | null }[])
    .filter((p) => p.client_listing !== true) // client watches are never promoted by the agent
    .map((p) => ({ p, n: score(`${p.title} ${p.brand ?? ''} ${p.category ?? ''} ${p.description ?? ''}`) + (named(p.title) ? 10 : 0) }))
    .filter((x) => x.n >= need)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8)
    .map((x) => x.p)
    .map((p) => ({ id: Number(p.id), title: p.title, brand: p.brand ?? '', category: p.category ?? '', priceEgp: Number(p.price_egp), about: (p.description ?? '').slice(0, 1000), url: `${SITE_URL}/products/${p.id}` }))

  const articles = posts.filter((a) => hit(`${a.title} ${a.titleAr ?? ''} ${a.excerpt}`)).slice(0, 4).map((a) => ({ title: a.title, summary: a.excerpt, url: `${SITE_URL}${postHref(a)}` }))
  return { query, products, articles }
}
