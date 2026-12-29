// src/components/admin/FeeGuide.tsx
// Under a price field in the admin: what EasyKash keeps from this price for each payment method, and the price to ask to still receive it.
// Numbers are estimates from the contract rates (see src/lib/easykash-fees.ts). Shown for your own products only; client listings are not paid online.

import { FEE_GROUPS, estimateFee, priceToReceive } from '@/lib/easykash-fees'

const n = (v: number) => Math.round(v).toLocaleString('en-US')

export default function FeeGuide({ price }: { price: number }) {
  if (!(price > 0)) return null
  return (
    <details className="rounded-xl border border-zinc-700 bg-zinc-900/60 p-3 text-xs text-zinc-300">
      <summary className="cursor-pointer font-semibold text-zinc-200">Online payment fees for {n(price)} EGP (EasyKash, estimate)</summary>
      <table className="mt-2 w-full text-left">
        <thead className="text-zinc-500"><tr><th className="py-1 pr-2 font-medium">If the customer pays by</th><th className="pr-2 font-medium">EasyKash keeps</th><th className="pr-2 font-medium">You receive</th><th className="font-medium">Ask this to receive {n(price)}</th></tr></thead>
        <tbody>
          {FEE_GROUPS.map((g) => { const fee = estimateFee(g.sample, price, ''); return (
            <tr key={g.label} className="border-t border-zinc-800"><td className="py-1 pr-2">{g.label}</td><td className="pr-2 text-red-300">{n(fee)}</td><td className="pr-2">{n(price - fee)}</td><td className="font-semibold text-white">{n(priceToReceive(g.sample, price))}</td></tr>
          ) })}
          <tr className="border-t border-zinc-800"><td className="py-1 pr-2">InstaPay, bank transfer, cash</td><td className="pr-2">0</td><td className="pr-2">{n(price)}</td><td className="font-semibold text-white">{n(price)}</td></tr>
        </tbody>
      </table>
      <p className="mt-2 text-zinc-500">The shop shows ONE price for every payment method. Pick the price you are happy with for the method your customers use most. Not included: bank instalment interest (7% / 13% / 19% for 6 / 12 / 18 months).</p>
    </details>
  )
}
