// src/app/admin/listings/sellers/page.tsx
// Everyone who listed a watch: contact details (private), how many listings, a private note, and a block switch.

import Link from 'next/link'
import { createAdminSupabaseClient } from '@/lib/supabase'
import type { Row } from '@/lib/seller-listing-service'
import ActionForm from '@/components/admin/ActionForm'
import { setSellerBlockedAction, setSellerNoteAction } from '../actions'

export const dynamic = 'force-dynamic'
const inp = 'rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white'

export default async function SellersPage() {
  const db = createAdminSupabaseClient()
  const { data, error } = await db.from('seller_listings').select('id, user_id, status, contact_name, contact_phone, contact_email, commission_egp, sold_price_egp').not('user_id', 'is', null)
  if (error) return <main className="mx-auto max-w-5xl p-6 text-amber-300">Run 20261210_01_seller_marketplace.sql in Supabase first.</main>
  const { data: profs } = await db.from('seller_profiles').select('*')
  const profile = new Map(((profs as Row[]) ?? []).map((p) => [String(p.user_id), p]))

  const by = new Map<string, Row[]>()
  for (const l of (data as Row[]) ?? []) by.set(String(l.user_id), [...(by.get(String(l.user_id)) ?? []), l])
  const sellers = [...by.entries()].sort((a, b) => b[1].length - a[1].length)

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between"><h1 className="text-2xl font-black text-white">Sellers</h1><Link href="/admin/listings" className="text-sm text-purple-300 underline">← Listings</Link></div>
      {sellers.length === 0 && <p className="rounded-xl bg-gray-900 p-6 text-gray-400">No sellers yet.</p>}
      <div className="space-y-4">
        {sellers.map(([uid, ls]) => {
          const p = profile.get(uid)
          const last = ls[0]
          const sold = ls.filter((l) => l.status === 'sold')
          const commission = sold.reduce((s, l) => s + (Number(l.commission_egp) || 0), 0)
          return (
            <section key={uid} className={`rounded-2xl border p-5 text-sm text-gray-300 ${p?.blocked ? 'border-red-700/60 bg-red-950/20' : 'border-gray-800 bg-gray-900'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="font-black text-white">{String(last.contact_name ?? 'Seller')} {p?.blocked ? <span className="text-red-300">· BLOCKED</span> : null}</p>
                  <p>📞 {String(last.contact_phone ?? '—')} · ✉️ {String(last.contact_email ?? '—')}</p></div>
                <p>{ls.length} listing{ls.length === 1 ? '' : 's'} · {sold.length} sold · commission {Math.round(commission).toLocaleString('en-US')} EGP</p>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <ActionForm action={setSellerNoteAction} label="Save note">
                  <input type="hidden" name="user_id" value={uid} />
                  <input name="note" maxLength={1000} defaultValue={String(p?.admin_note ?? '')} placeholder="Private note" className={`${inp} w-full md:w-64`} />
                </ActionForm>
                {p?.blocked ? (
                  <ActionForm action={setSellerBlockedAction} label="Unblock" tone="go"><input type="hidden" name="user_id" value={uid} /><input type="hidden" name="blocked" value="0" /></ActionForm>
                ) : (
                  <ActionForm action={setSellerBlockedAction} label="Block seller" tone="stop" confirm="Block this seller? They cannot send new listings.">
                    <input type="hidden" name="user_id" value={uid} /><input type="hidden" name="blocked" value="1" />
                    <input name="reason" maxLength={300} placeholder="Reason (private)" className={`${inp} w-full md:w-56`} />
                  </ActionForm>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </main>
  )
}
