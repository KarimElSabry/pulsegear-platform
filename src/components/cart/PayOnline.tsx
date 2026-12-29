// src/components/cart/PayOnline.tsx
// "Pay in full online" on the customer's order page. Opens the EasyKash payment page.

'use client'

import { useState } from 'react'
import { egp } from '@/lib/checkout-core'
import { CHANGE_OF_MIND } from '@/lib/payments-display'
import PaymentLogos from '@/components/layout/PaymentLogos'
import { VAT_ON_BUYER } from '@/lib/easykash-fees'

export default function PayOnline({ code, token, total }: { code: string; token: string; total: number }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function pay() {
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/checkout/pay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, token }) })
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (res.ok && data.url) { window.location.href = data.url; return }
      setError(data.error || 'Could not open the payment page. Please try again.')
    } catch { setError('Could not open the payment page. Check your connection and try again.') }
    setBusy(false)
  }
  return (
    <section className="mt-6 rounded-2xl border border-sky-700 bg-sky-900/20 p-5">
      <h2 className="text-lg font-black text-white">Option 1: pay in full online</h2>
      <p className="mt-1 text-sm text-zinc-300">Pay {egp(total)} now by bank card, mobile wallet, Fawry or Aman, or an instalment plan. The payment page is run by our payment partner EasyKash. Nothing is due on delivery.</p>
      <p className="mt-2 text-xs text-zinc-400">{CHANGE_OF_MIND}</p>
      <PaymentLogos className="mt-3" />
      <button type="button" onClick={pay} disabled={busy} className="mt-4 w-full rounded-full bg-sky-500 px-6 py-3 font-black text-black hover:bg-sky-400 disabled:opacity-60">
        {busy ? 'Opening the payment page…' : `Pay ${egp(total)} online`}
      </button>
      {VAT_ON_BUYER && <p className="mt-3 text-xs text-zinc-400">EasyKash adds the VAT on its service fee on the payment page, so the amount you see there can be slightly higher than {egp(total)}.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      <p className="mt-3 text-sm"><a href="/faq" target="_blank" rel="noopener" className="text-sky-300 underline">How to pay online, step by step</a></p>
      <p className="mt-3 text-xs text-zinc-500">Option 2 is below: pay a 50% deposit by InstaPay or bank transfer and the rest in cash on delivery.</p>
    </section>
  )
}
