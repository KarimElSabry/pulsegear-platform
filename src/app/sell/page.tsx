// src/app/sell/page.tsx
// "Sell your watch through Pulse Gear": how it works, what photos are needed (including the on-wrist proof), the commission in plain
// words, safety, real numbers, and the sign-up button. Only real numbers and real reviews are shown here, nothing invented.

import type { Metadata } from 'next'
import Link from 'next/link'
import { createAdminSupabaseClient } from '@/lib/supabase'
import FaqList, { type FaqItem } from '@/components/blog/FaqList'
import Testimonials from '@/components/home/Testimonials'
import { SELLER_REVIEWS } from '@/content/seller-reviews'
import { PHOTO_GUIDE, COMMISSION_MAX, COMMISSION_MIN, payoutAt } from '@/lib/seller-listings'
import { SITE_URL } from '@/lib/site'
import SoldExamples, { type SoldExample } from '@/components/sell/SoldExamples'

export const revalidate = 600

export const metadata: Metadata = {
  title: 'Sell your watch in Egypt through Pulse Gear',
  description: 'Send us your Garmin, Polar or Coros watch. We list it, find serious buyers and connect you. You pay a commission of 5% to 15% only if it sells.',
  alternates: { canonical: `${SITE_URL}/sell` },
}

const ICON: Record<string, string> = { wear: '🤚⌚', dial: '⌚', caseback: '🔢', side: '↔️', clasp: '🔗', box_papers: '📦', other: '📷' }

const STEPS = [
  { t: 'Create your account', d: 'Sign up (or log in) and confirm your email. It takes a minute, and it keeps the marketplace safe.' },
  { t: 'Add your watch', d: 'Five short steps on your phone: the watch and what is included, its history and condition (a quick checklist), photos, the price you want to receive, and where you are. Your draft is saved as you go.' },
  { t: 'We review it', d: 'We check every listing by hand, usually within a day or two. If something is missing we tell you exactly what to fix.' },
  { t: 'It goes live', d: 'Your watch appears on the website. We then agree the commission with you (5% to 15% of the final price). It is only due if the watch sells.' },
  { t: 'We check the buyer', d: 'When someone is interested, we email you. We make sure the buyer is real and serious, and only then share your details with each other.' },
  { t: 'Meet and sell', d: 'You agree a meeting directly. Tell us when it is sold, and we move it to the Sold Archive.' },
]

const FAQ: FaqItem[] = [
  { q: 'What does it cost?', a: 'Nothing to list. If your watch sells we keep a commission of 5% to 15% of the final selling price. We agree the exact percentage with you after your listing is live and before we share any buyer details.', qAr: 'كام التكلفة؟', aAr: 'العرض مجاني. لو الساعة اتباعت بناخد عمولة من 5% لـ 15% من سعر البيع النهائي، ونتفق معاك على النسبة بعد نشر الإعلان وقبل ما نشارك أي بيانات مشتري.' },
  { q: 'Why do you ask for a photo of the watch on my wrist?', a: 'It proves the watch is really with you, which protects buyers and honest sellers from fake and stolen listings. Write today’s date and “Pulse Gear” on a paper next to it. This photo is private: it is never shown on the website.', qAr: 'ليه محتاجين صورة الساعة على إيدك؟', aAr: 'عشان نتأكد إن الساعة معاك فعلاً، وده بيحمي المشترين والبايعين الصادقين. اكتب تاريخ النهارده و"Pulse Gear" على ورقة جنبها. الصورة دي خاصة ومش بتظهر على الموقع.' },
  { q: 'Who sees my phone number?', a: 'Nobody on the website. We share it only with a buyer whose interest we checked, and we send you that buyer’s details at the same time. Buyers see only your city and governorate.', qAr: 'مين بيشوف رقم تليفوني؟', aAr: 'محدش على الموقع. بنشاركه بس مع مشتري اتأكدنا إنه جاد، وبنبعتلك بياناته في نفس الوقت. المشترون بيشوفوا المدينة والمحافظة بس.' },
  { q: 'Can I change my listing after it is live?', a: 'Yes. Open My watches and edit it. Your changes are sent to us first and the website keeps showing the current version until we approve them.', qAr: 'أقدر أعدّل الإعلان بعد النشر؟', aAr: 'أيوه. افتح "ساعاتي" وعدّل. التعديلات بتوصلنا الأول والموقع يفضل بيعرض النسخة الحالية لحد ما نوافق.' },
  { q: 'What if my watch sells somewhere else?', a: 'Please tell us at once so we take the listing down. The commission applies to a sale to a buyer we introduced to you.', qAr: 'لو الساعة اتباعت في مكان تاني؟', aAr: 'من فضلك قولنا فوراً عشان نشيل الإعلان. العمولة بتسري على البيع لمشتري إحنا عرّفناه عليك.' },
  { q: 'Is it safe to meet a buyer?', a: 'Meet in a public place in daylight, check the serial number matches, and only hand over the watch when you are both happy. If the buyer pays by bank transfer, wait until the money arrives. We email these tips to both sides.', qAr: 'المقابلة آمنة؟', aAr: 'اتقابلوا في مكان عام نهاراً، اتأكد إن السيريال متطابق، وماتسلّمش الساعة إلا لما الطرفين يرتاحوا. لو الدفع تحويل بنكي استنى لحد ما الفلوس توصل.' },
]

async function numbers(): Promise<{ available: number; sold: number; viaClients: number; examples: SoldExample[] } | null> {
  try {
    const db = createAdminSupabaseClient()
    const [a, s, c] = await Promise.all([
      db.from('products').select('id', { count: 'exact', head: true }).eq('status', 'available'),
      db.from('products').select('id', { count: 'exact', head: true }).eq('status', 'sold'),
      // every watch sold for a client: the ones you listed by hand and the ones listed through the marketplace are both marked client_listing
      db.from('products').select('id', { count: 'exact', head: true }).eq('status', 'sold').eq('client_listing', true),
    ])
    if (a.error || s.error) return null
    // a pool of real sold client watches with a public photo; each visitor sees a different few (see SoldExamples)
    const { data: rows } = await db.from('products').select('id, title, images:product_images(image_url, is_primary, display_order)').eq('status', 'sold').eq('client_listing', true).order('sold_at', { ascending: false, nullsFirst: false }).limit(16)
    const examples: SoldExample[] = ((rows as { id: number; title: string; images: { image_url: string; is_primary: boolean; display_order: number }[] | null }[] | null) ?? []).flatMap((r) => {
      const img = [...(r.images ?? [])].sort((x, y) => Number(y.is_primary) - Number(x.is_primary) || x.display_order - y.display_order)[0]
      return img?.image_url ? [{ id: Number(r.id), title: r.title, image: img.image_url }] : []
    })
    return { available: a.count ?? 0, sold: s.count ?? 0, viaClients: c.error ? 0 : c.count ?? 0, examples }
  } catch { return null }
}

export default async function SellPage() {
  const n = await numbers()
  return (
    <main className="container-x space-y-16 py-12 md:py-16">
      <header className="mx-auto max-w-3xl text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-red-400">Sell with Pulse Gear</p>
        <h1 className="mt-3 text-4xl font-black uppercase leading-tight text-white md:text-5xl">Sell your watch without the hassle</h1>
        <p className="mt-4 text-lg text-zinc-300">We list it, we find serious buyers, and we connect you. You pay a commission of {COMMISSION_MIN}% to {COMMISSION_MAX}% <b>only if it sells</b>.</p>
        <Link href="/sell/new" className="mt-8 inline-block rounded-full bg-red-600 px-8 py-4 text-lg font-black text-white hover:bg-red-700">Add your watch</Link>
        <p className="mt-3 text-sm text-zinc-500">Takes about 10 minutes · free to list</p>
      </header>

      <section aria-labelledby="how">
        <h2 id="how" className="mb-6 text-center text-2xl font-black uppercase text-white">How it works</h2>
        <ol className="mx-auto grid max-w-5xl gap-4 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.t} className="card p-5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-red-600 text-sm font-black text-white">{i + 1}</span>
              <h3 className="mt-3 font-black text-white">{s.t}</h3>
              <p className="mt-1 text-sm leading-relaxed text-zinc-400">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="photos" className="mx-auto max-w-5xl">
        <h2 id="photos" className="text-center text-2xl font-black uppercase text-white">The photos we need</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-zinc-400">Good photos sell watches faster. You need at least 5, including the three marked required. Show the watch from different angles, everything you include, and every scratch up close.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {PHOTO_GUIDE.map((g) => (
            <div key={g.kind} className={`rounded-2xl border p-5 ${g.kind === 'wear' ? 'border-red-600/60 bg-red-950/20 md:col-span-2' : 'border-zinc-800 bg-zinc-900'}`}>
              <div className="flex items-center gap-3">
                <span className="grid h-14 w-20 shrink-0 place-items-center rounded-lg border-2 border-dashed border-zinc-600 text-2xl" aria-hidden="true">{ICON[g.kind]}</span>
                <div>
                  <h3 className="font-black text-white">{g.title} {g.required && <span className="ml-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">required</span>}</h3>
                  <p className="mt-1 text-sm text-zinc-400">{g.hint}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-center text-sm text-zinc-500">Tip: natural light, plain background, no filters. Please do not write phone numbers or social accounts in your listing: we share contacts for you.</p>
      </section>

      <section aria-labelledby="commission" className="mx-auto max-w-3xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
        <h2 id="commission" className="text-2xl font-black uppercase text-white">The commission, in plain words</h2>
        <ul className="mt-4 space-y-2 text-zinc-300">
          <li>• Listing is <b>free</b>. You pay nothing if the watch does not sell.</li>
          <li>• If it sells, we keep <b>{COMMISSION_MIN}% to {COMMISSION_MAX}%</b> of the final selling price.</li>
          <li>• We agree the exact percentage with you <b>after your watch is live</b> and before we share any buyer details. You always see it before you agree.</li>
        </ul>
        <p className="mt-4 rounded-xl bg-zinc-950 p-4 text-sm text-zinc-300">Example: your watch sells for <b className="text-white">40,000 EGP</b>. At 10% our commission is 4,000 EGP and you receive <b className="text-white">{payoutAt(40000, 10).toLocaleString('en-US')} EGP</b>.</p>
      </section>

      <section aria-labelledby="safe" className="mx-auto max-w-3xl">
        <h2 id="safe" className="text-2xl font-black uppercase text-white">Safe for sellers and buyers</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {[
            ['🔒 Your details stay private', 'Buyers see only your city and governorate. We share your phone only with a buyer we checked.'],
            ['✅ We check every listing and buyer', 'Every listing is reviewed by hand, and every interested buyer is checked before anyone gets a phone number.'],
            ['🤝 Meet the safe way', 'Public place, daylight, check the serial number, and hand over only when both are happy. If paying by transfer, wait for the money first.'],
            ['✏️ You stay in control', 'Edit or withdraw your listing any time from My watches. Changes to a live listing are approved by us first.'],
          ].map(([t, d]) => (<div key={t} className="card p-5"><h3 className="font-black text-white">{t}</h3><p className="mt-1 text-sm text-zinc-400">{d}</p></div>))}
        </div>
      </section>

      {n && (
        <section aria-labelledby="proof" className="mx-auto max-w-4xl text-center">
          <h2 id="proof" className="text-2xl font-black uppercase text-white">Pulse Gear in numbers</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[[n.sold, 'items sold'], [n.available, 'items on sale now'], [n.viaClients, 'sold for clients']].map(([v, l]) => (
              <div key={String(l)} className="card p-6"><p className="text-4xl font-black text-white">{Number(v).toLocaleString('en-US')}</p><p className="mt-1 text-sm text-zinc-400">{l}</p></div>
            ))}
          </div>
          <SoldExamples pool={n.examples} />
        </section>
      )}

      {SELLER_REVIEWS.length > 0 && (
        <section aria-labelledby="sellers" className="mx-auto max-w-4xl">
          <h2 id="sellers" className="text-center text-2xl font-black uppercase text-white">What sellers say</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {SELLER_REVIEWS.map((r) => (
              <figure key={r.quote} className="card p-5">
                <blockquote className="text-zinc-200">“{r.quote}”</blockquote>
                <figcaption className="mt-3 text-sm text-zinc-500">{r.name} · {r.watch}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Customer messages"><Testimonials /></section>

      <div className="mx-auto max-w-3xl"><FaqList items={FAQ} title="Questions sellers ask" /></div>

      <div className="text-center">
        <Link href="/sell/new" className="inline-block rounded-full bg-red-600 px-8 py-4 text-lg font-black text-white hover:bg-red-700">Add your watch</Link>
        <p className="mt-3 text-sm text-zinc-500">Already sent one? <Link href="/account/watches" className="underline hover:text-white">See my watches</Link></p>
      </div>
    </main>
  )
}
