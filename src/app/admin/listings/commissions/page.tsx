// src/app/admin/listings/commissions/page.tsx
// The commission ledger: one line per sold listing, due vs paid, with totals. A standalone record; it is not part of the finance engine.

import Link from 'next/link'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { listingTitle, type Row } from '@/lib/seller-listing-service'
import ActionForm from '@/components/admin/ActionForm'
import { setCommissionPaidAction } from '../actions'

export const dynamic = 'force-dynamic'
const egp = (n: number) => `${Math.round(n).toLocaleString('en-US')} EGP`
const day = (iso: unknown) => (iso ? new Date(String(iso)).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo' }) : '—')

export default async function CommissionsPage() {
  const db = createAdminSupabaseClient()
  const { data, error } = await db.from('seller_listings').select('*').eq('status', 'sold').order('sold_at', { ascending: false })
  if (error) return <main className="mx-auto max-w-5xl p-6 text-amber-300">Run 20261210_01_seller_marketplace.sql in Supabase first.</main>
  const rows = (data as Row[]) ?? []
  const due = rows.filter((l) => !l.commission_paid_at).reduce((s, l) => s + (Number(l.commission_egp) || 0), 0)
  const paid = rows.filter((l) => l.commission_paid_at).reduce((s, l) => s + (Number(l.commission_egp) || 0), 0)
  const noPct = rows.filter((l) => l.commission_egp === null || l.commission_egp === undefined).length

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between"><h1 className="text-2xl font-black text-white">Commissions</h1><Link href="/admin/listings" className="text-sm text-purple-300 underline">← Listings</Link></div>
      <div className="mb-6 grid grid-cols-2 gap-3 text-center md:grid-cols-3">
        <div className="rounded-xl bg-gray-900 p-4"><p className="text-xs text-gray-500">Still to collect</p><p className="text-xl font-black text-amber-300">{egp(due)}</p></div>
        <div className="rounded-xl bg-gray-900 p-4"><p className="text-xs text-gray-500">Collected</p><p className="text-xl font-black text-green-300">{egp(paid)}</p></div>
        <div className="rounded-xl bg-gray-900 p-4"><p className="text-xs text-gray-500">Sales</p><p className="text-xl font-black text-white">{rows.length}</p></div>
      </div>
      {noPct > 0 && <p className="mb-4 rounded-lg bg-amber-950/30 p-3 text-sm text-amber-200">{noPct} sale(s) have no commission recorded because it was never agreed. Agree it with the seller and the amount will need entering by hand.</p>}
      <div className="overflow-x-auto rounded-2xl border border-gray-800">
        <table className="w-full text-left text-sm text-gray-300">
          <thead className="bg-gray-900 text-xs text-gray-500"><tr><th className="p-3">Sold</th><th>Watch</th><th>Seller</th><th>Price</th><th>%</th><th>Commission</th><th>Paid</th></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={String(l.id)} className="border-t border-gray-800">
                <td className="p-3">{day(l.sold_at)}</td><td>{listingTitle(l)}</td><td>{String(l.contact_name ?? '')}<br /><span className="text-xs text-gray-500">{String(l.contact_phone ?? '')}</span></td>
                <td>{egp(Number(l.sold_price_egp))}</td><td>{l.commission_pct == null ? '—' : String(l.commission_pct)}</td><td className="font-bold text-white">{l.commission_egp !== null && l.commission_egp !== undefined ? egp(Number(l.commission_egp)) : '—'}</td>
                <td>
                  <ActionForm action={setCommissionPaidAction} label={l.commission_paid_at ? `Paid ${day(l.commission_paid_at)} · undo` : 'Mark paid'} tone={l.commission_paid_at ? 'neutral' : 'go'}>
                    <input type="hidden" name="listing_id" value={String(l.id)} /><input type="hidden" name="paid" value={l.commission_paid_at ? '0' : '1'} />
                  </ActionForm>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-gray-500">No sales yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  )
}
