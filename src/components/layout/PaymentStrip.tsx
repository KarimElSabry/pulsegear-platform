// src/components/layout/PaymentStrip.tsx
// "Secure online payment by EasyKash" + the payment methods, shown in the footer once online payment is live.
// The official logo is used when public/payments/easykash.png exists; otherwise the name is written as text.

'use client'

import { useState } from 'react'
import { EASYKASH_LIVE } from '@/lib/payments-display'
import PaymentLogos from './PaymentLogos'

export default function PaymentStrip() {
  const [logo, setLogo] = useState(true)
  if (!EASYKASH_LIVE) return null
  return (
    <div className="mt-10 border-t border-line pt-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="text-xs font-bold text-zinc-500">Payment partner</span>
        {logo
          // eslint-disable-next-line @next/next/no-img-element -- optional file the owner adds later; a missing file falls back to text
          ? <img src="/payments/easykash.png" alt="EasyKash" className="h-9 w-auto rounded bg-white px-2 py-1" onError={() => setLogo(false)} />
          : <span className="text-base font-black text-white">EasyKash</span>}
        <span className="text-sm text-zinc-400">Pay online in full, or 50% deposit and the rest on delivery.</span>
      </div>
      <PaymentLogos className="mt-4" />
      <p className="mt-3 text-xs text-zinc-500">Also accepted: InstaPay, bank transfer and cash on delivery. Online payment is for Pulse Gear&apos;s own products.</p>
    </div>
  )
}
