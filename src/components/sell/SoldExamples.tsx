// src/components/sell/SoldExamples.tsx
// Real watches already sold for Pulse Gear clients. The page sends a pool of them and each visitor sees a different handful
// (the shuffle runs in the browser, so the page itself can stay cached).

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

export type SoldExample = { id: number; title: string; image: string }

export default function SoldExamples({ pool, show = 4 }: { pool: SoldExample[]; show?: number }) {
  const [picked, setPicked] = useState<SoldExample[]>(() => pool.slice(0, show))
  useEffect(() => {
    const a = [...pool]
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
    setPicked(a.slice(0, show))
  }, [pool, show])
  if (pool.length === 0) return null
  return (
    <div className="mt-8">
      <p className="text-sm font-semibold text-zinc-400">Some of the watches we sold for clients</p>
      <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {picked.map((p) => (
          <li key={p.id} className="relative overflow-hidden rounded-xl bg-zinc-900">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.image} alt={p.title} loading="lazy" className="aspect-square w-full object-cover" />
            <span className="absolute left-2 top-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase text-white">Sold</span>
            <p className="truncate p-2 text-left text-xs text-zinc-300">{p.title}</p>
          </li>
        ))}
      </ul>
      <Link href="/sold" className="mt-3 inline-block text-sm font-bold text-red-400 underline">See the Sold Archive</Link>
    </div>
  )
}
