// src/app/confirm-delivery/[token]/page.tsx
// The page behind the "Confirm I received my order" link: the items of the order and the signing form. Nothing private is shown.

import type { Metadata } from 'next'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { CONSENT_TEXT, loadConfirmation } from '@/lib/delivery-confirm'
import SignReceipt from './SignReceipt'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Confirm delivery | Pulse Gear', robots: { index: false, follow: false } }

export default async function ConfirmDeliveryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const c = await loadConfirmation(createAdminSupabaseClient(), token)
  if (!c) return (
    <main className="mx-auto max-w-xl px-6 py-20 text-center">
      <h1 className="text-2xl font-black text-white">This link is not valid</h1>
      <p className="mt-3 text-zinc-400">Please open the link from our message again, or contact us on Instagram or WhatsApp.</p>
    </main>
  )
  return (
    <main className="mx-auto max-w-xl px-6 py-16 text-center">
      <h1 className="text-3xl font-black text-white">{c.confirmedAt ? 'Thank you! ✅' : 'Confirm you received your order'}</h1>
      <p className="mt-3 text-zinc-300">Order <strong>{c.orderRef}</strong></p>
      {c.items.length > 0 && (
        <ul className="mx-auto mt-4 max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-left text-sm text-zinc-200">
          {c.items.map((item, i) => <li key={i} className="py-1">• {item}</li>)}
        </ul>
      )}
      {c.confirmedAt ? (
        <>
          <p className="mt-6 text-zinc-300">Signed by <strong>{c.signedName}</strong> on {new Date(c.confirmedAt).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })} (Cairo time).</p>
          <p className="mt-2 text-zinc-400" dir="rtl">شكراً! تم تسجيل تأكيد الاستلام.</p>
        </>
      ) : <SignReceipt token={token} consentText={CONSENT_TEXT} />}
    </main>
  )
}
