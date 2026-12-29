// src/components/layout/PaymentLogos.tsx
// One white chip per payment method. A logo file is used when it exists in public/payments (name.svg, then name.png); otherwise the name is written.
// File name = the method in small letters with dashes: "Apple Pay" -> apple-pay.svg, "valU" -> valu.png, "Mobile wallets" -> mobile-wallets.png.

'use client'

import { useState } from 'react'
import { PAYMENT_METHODS } from '@/lib/payments-display'

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function Chip({ name }: { name: string }) {
  const [tryNo, setTryNo] = useState(0) // 0 = svg, 1 = png, 2 = text
  return (
    <li className="flex h-8 min-w-12 items-center justify-center rounded-md bg-white px-2.5 text-xs font-bold text-zinc-900">
      {tryNo < 2
        // eslint-disable-next-line @next/next/no-img-element -- optional files the owner adds; a missing file falls back to the name
        ? <img src={`/payments/${slug(name)}.${tryNo === 0 ? 'svg' : 'png'}`} alt={name} className="h-5 w-auto max-w-16 object-contain" onError={() => setTryNo(tryNo + 1)} />
        : name}
    </li>
  )
}

export default function PaymentLogos({ className = '' }: { className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`} aria-label="Payment methods we accept online">
      {PAYMENT_METHODS.map((m) => <Chip key={m} name={m} />)}
    </ul>
  )
}
