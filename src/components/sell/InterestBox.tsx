// src/components/sell/InterestBox.tsx
// Replaces the buy buttons on a marketplace watch. The page stays cached for everyone, so login is checked by the server action:
// if the visitor is not signed in, the answer says so and we show a login link that brings them back here.

'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { expressInterestAction } from '@/app/sell/actions'

export default function InterestBox({ productId, priceEgp, place, held }: { productId: number; priceEgp: number; place: string; held: boolean }) {
  const path = usePathname()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [hp, setHp] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ ok: boolean; message: string } | null>(null)
  const needsLogin = !!res && !res.ok && /log in/i.test(res.message)

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setRes(null)
    setRes(await expressInterestAction(productId, { name, phone, message }, hp))
    setBusy(false)
  }

  const input = 'mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-white'
  return (
    <div className="space-y-4">
      <div>
        <p className="text-3xl font-black text-white">{Math.round(priceEgp).toLocaleString('en-US')} EGP</p>
        <p className="mt-1 text-sm text-sky-300">Listed by a Pulse Gear client{place ? ` · ${place}` : ''}</p>
      </div>
      {held && <p className="rounded-xl bg-amber-950/30 p-3 text-sm text-amber-200">A buyer is already talking to the seller. You can still tell us you are interested in case it falls through.</p>}

      {res?.ok ? (
        <p role="status" className="rounded-xl border border-green-700/40 bg-green-950/30 p-4 text-sm text-green-200">{res.message}</p>
      ) : (
        <form onSubmit={send} className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <h2 className="font-black text-white">Interested? Tell us.</h2>
          <p className="text-sm text-zinc-400">Pulse Gear checks with the seller and, once we confirm it is serious, we introduce you to each other. Your phone number is never shown on the website.</p>
          <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" value={hp} onChange={(e) => setHp(e.target.value)} className="hidden" name="website" />
          <label className="block text-sm text-zinc-300">Your name<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
          <label className="block text-sm text-zinc-300">Phone (WhatsApp)<input required inputMode="tel" maxLength={25} value={phone} onChange={(e) => setPhone(e.target.value)} className={input} /></label>
          <label className="block text-sm text-zinc-300">Short message<textarea required rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="When could you meet? Cash or transfer?" className={input} /></label>
          <button disabled={busy} className="w-full rounded-xl bg-red-600 py-3 font-bold text-white hover:bg-red-700 disabled:opacity-50">{busy ? 'Sending…' : "I'm interested"}</button>
          {res && !res.ok && <p role="alert" className="text-sm text-red-400">{res.message}</p>}
          {needsLogin && <Link href={`/auth/login?next=${encodeURIComponent(path || '/')}`} className="block text-center text-sm font-bold text-red-400 underline">Log in or create an account</Link>}
        </form>
      )}
    </div>
  )
}
