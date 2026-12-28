// src/app/marketplace/page.tsx
// Watches and gear listed by people in Egypt, kept apart from Pulse Gear's own shop (/products).
// Only claims we can keep: each listing is reviewed by Pulse Gear before it goes live, and Pulse Gear introduces buyer and seller.

import type { Metadata } from 'next'
import Link from 'next/link'
import ProductGrid from '@/components/product/ProductGrid'
import { SITE_URL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Marketplace: sports watches and gear from people in Egypt | Pulse Gear',
  description: 'Garmin, Polar and Coros watches and gear listed by trusted people in Egypt. Every listing is reviewed by Pulse Gear before it goes live.',
  alternates: { canonical: `${SITE_URL}/marketplace` },
}

const POINTS = [
  ['👀', 'Reviewed first', 'Pulse Gear reviews every listing before it goes live, including photos of the watch on the wrist.'],
  ['🤝', 'We introduce you', 'Show interest and the team checks it, then connects you with the owner. No contact details are posted publicly.'],
  ['🇪🇬', 'People in Egypt', 'Each watch is listed by its owner. Pulse Gear is not the seller of these items.'],
]

export default function MarketplacePage() {
  return (
    <main className="max-w-6xl mx-auto px-6 py-16">
      <span className="text-xs font-bold uppercase tracking-widest text-sky-300">Marketplace · trusted people only</span>
      <h1 className="mt-2 text-4xl font-black text-white uppercase">Listed by people in Egypt</h1>
      <p className="mt-3 max-w-2xl text-zinc-400">
        Watches and gear from our community, kept separate from Pulse Gear&apos;s own stock.
        Looking for our own products? <Link href="/products" className="font-bold text-red-400 underline">Go to the shop</Link>.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {POINTS.map(([icon, title, text]) => (
          <div key={title} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
            <p className="text-2xl">{icon}</p>
            <p className="mt-2 font-bold text-white">{title}</p>
            <p className="mt-1 text-sm text-zinc-400">{text}</p>
          </div>
        ))}
      </div>
      <div className="my-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-5">
        <p className="font-bold text-white">Have a watch to sell? List it here and pay a commission only if it sells.</p>
        <Link href="/sell" className="rounded-full bg-red-600 px-6 py-3 font-black text-white hover:bg-red-700">Sell your watch</Link>
      </div>
      <ProductGrid filterSeller="Client listing" filterAvailability="In Stock" />
    </main>
  )
}
