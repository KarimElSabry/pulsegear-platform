// src/app/admin/receipts/page.tsx
// Your record of signed deliveries: who signed, when, from which network address, and the signature itself. Keep these (18 months at least).

import { createAdminSupabaseClient } from '@/lib/supabase'
import { SITE_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'

type Row = { order_ref: string; token: string; items: string | null; created_at: string; confirmed_at: string | null; signed_name: string | null; signature_png: string | null; confirmed_ip: string | null; consent_text: string | null }
const when = (v: string) => new Date(v).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })

export default async function ReceiptsPage() {
  const { data, error } = await createAdminSupabaseClient().from('delivery_confirmations')
    .select('order_ref, token, items, created_at, confirmed_at, signed_name, signature_png, confirmed_ip, consent_text').order('created_at', { ascending: false }).limit(200)
  const rows = (data as Row[] | null) ?? []
  return (
    <main className="mx-auto max-w-5xl px-6 py-10 text-gray-100">
      <h1 className="text-2xl font-bold">✍️ Delivery receipts</h1>
      <p className="mt-1 text-sm text-gray-400">A link is made when you set an order to Delivered. Send it to the customer; the signed record appears here. Newest 200, Cairo time.</p>
      {error && <p className="mt-4 rounded-lg border border-red-800 bg-red-900/20 p-3 text-sm text-red-200">Could not load. Run the SQL file 20261229_01_delivery_confirmations.sql in Supabase.</p>}
      {!error && rows.length === 0 && <p className="mt-6 text-gray-400">No links yet.</p>}
      <div className="mt-6 space-y-4">
        {rows.map((r) => (
          <div key={r.token} className="rounded-xl border border-gray-800 bg-gray-900 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="font-mono">{r.order_ref}</b>
              {r.confirmed_at ? <span className="rounded-full bg-green-900/40 px-3 py-1 text-xs font-bold text-green-300">Signed {when(r.confirmed_at)}</span>
                : <span className="rounded-full bg-amber-900/40 px-3 py-1 text-xs font-bold text-amber-300">Waiting since {when(r.created_at)}</span>}
            </div>
            {r.items && <p className="mt-2 whitespace-pre-line text-sm text-gray-300">{r.items}</p>}
            {r.confirmed_at ? (
              <div className="mt-3 flex flex-wrap items-end gap-4 text-sm text-gray-300">
                {/* eslint-disable-next-line @next/next/no-img-element -- a small picture stored in the database, not a file */}
                {r.signature_png?.startsWith('data:image/png;base64,') && <img src={r.signature_png} alt={`Signature of ${r.signed_name ?? 'the customer'}`} className="h-24 rounded bg-white" />}
                <div><p>Signed by: <b>{r.signed_name}</b></p><p className="text-gray-500">Network address: {r.confirmed_ip}</p><p className="mt-1 max-w-md text-xs text-gray-500">{r.consent_text}</p></div>
              </div>
            ) : <p className="mt-2 break-all text-xs text-gray-500">Link to send: {SITE_URL}/confirm-delivery/{r.token}</p>}
          </div>
        ))}
      </div>
    </main>
  )
}
