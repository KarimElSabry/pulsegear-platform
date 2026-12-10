// src/components/sell/WatchActions.tsx
// The buttons of one listing in "My watches". Each one calls a server action and shows the answer; the page is refreshed by the action.

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { agreeCommissionAction, claimSoldAction, stillAvailableAction, withdrawListingAction, type SellResult } from '@/app/sell/actions'

type Props = {
  id: string
  status: string
  commissionPct: number | null
  commissionAgreed: boolean
  askToConfirm: boolean
  soldClaimed: boolean
  editable: boolean
}

const btn = 'rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50'

export default function WatchActions({ id, status, commissionPct, commissionAgreed, askToConfirm, soldClaimed, editable }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<SellResult | null>(null)
  const [soldOpen, setSoldOpen] = useState(false)
  const [price, setPrice] = useState('')

  async function run(name: string, fn: () => Promise<SellResult>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(name); setMsg(null)
    const r = await fn()
    setBusy(null); setMsg(r)
    if (r.ok) router.refresh()
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {editable && <Link href={`/sell/${id}`} className={`${btn} bg-zinc-800 text-white hover:bg-zinc-700`}>{status === 'needs_changes' ? 'Fix and send again' : status === 'draft' ? 'Continue' : 'Edit'}</Link>}

        {status === 'live' && commissionPct !== null && !commissionAgreed && (
          <button disabled={busy !== null} onClick={() => run('agree', () => agreeCommissionAction(id, commissionPct), `Agree to a commission of ${commissionPct}% if your watch sells?`)} className={`${btn} bg-green-600 text-white hover:bg-green-700`}>
            {busy === 'agree' ? 'Saving…' : `Agree to ${commissionPct}% commission`}
          </button>
        )}

        {(status === 'live' || status === 'expired') && askToConfirm && (
          <button disabled={busy !== null} onClick={() => run('still', () => stillAvailableAction(id))} className={`${btn} bg-amber-500 text-black hover:bg-amber-400`}>{busy === 'still' ? 'Saving…' : status === 'expired' ? 'Bring it back' : 'Still available'}</button>
        )}

        {status === 'live' && !soldClaimed && <button disabled={busy !== null} onClick={() => setSoldOpen((v) => !v)} className={`${btn} bg-zinc-800 text-white hover:bg-zinc-700`}>I sold it</button>}

        {['draft', 'submitted', 'needs_changes', 'live'].includes(status) && (
          <button disabled={busy !== null} onClick={() => run('withdraw', () => withdrawListingAction(id), 'Withdraw this listing? It will be taken off the website.')} className={`${btn} border border-zinc-700 text-zinc-300 hover:text-white`}>{busy === 'withdraw' ? 'Working…' : 'Withdraw'}</button>
        )}
      </div>

      {soldOpen && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-zinc-950 p-3">
          <label className="text-sm text-zinc-300">Price it sold for (EGP, optional)
            <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className="mt-1 block w-44 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-white" />
          </label>
          <button disabled={busy !== null} onClick={() => run('sold', () => claimSoldAction(id, price))} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>{busy === 'sold' ? 'Sending…' : 'Tell Pulse Gear it is sold'}</button>
          <p className="w-full text-xs text-zinc-500">We will confirm the sale with you before we close the listing.</p>
        </div>
      )}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-green-400' : 'text-red-400'}`}>{msg.message}</p>}
    </div>
  )
}
