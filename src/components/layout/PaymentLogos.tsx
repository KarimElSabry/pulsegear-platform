// src/components/layout/PaymentLogos.tsx
// One white chip per payment method: its logo when we have the file, otherwise its name.
// To add a logo, put the file in public/payments and add one line to LOGOS. Only listed files are loaded,
// so a missing file can never show as a broken picture.

import { PAYMENT_METHODS } from '@/lib/payments-display'

const LOGOS: Partial<Record<(typeof PAYMENT_METHODS)[number], string>> = {
  Visa: 'visa.svg', Mastercard: 'mastercard.svg', Meeza: 'meeza.svg', 'Apple Pay': 'apple-pay.svg',
  Fawry: 'fawry.png', Contact: 'contact.webp', Klivvr: 'klivvr.png',
}

export default function PaymentLogos({ className = '' }: { className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`} aria-label="Payment methods we accept online">
      {PAYMENT_METHODS.map((m) => (
        <li key={m} className="flex h-9 min-w-12 items-center justify-center rounded-md bg-white px-2.5 text-xs font-bold text-zinc-900">
          {LOGOS[m]
            // eslint-disable-next-line @next/next/no-img-element -- small fixed files, nothing for the image resizer to do
            ? <img src={`/payments/${LOGOS[m]}`} alt={m} width={64} height={24} className="h-6 w-auto max-w-16 object-contain" />
            : m}
        </li>
      ))}
    </ul>
  )
}
