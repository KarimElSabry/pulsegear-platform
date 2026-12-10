// src/app/admin/listings/page.tsx
// The owner's control room for seller listings: queue by status, full review panel (seller contact, serial, all photos incl. the private proof),
// red flags, approve / send back / reject / delete, commission, interests (Introduce), hold, sold, and edits waiting for approval.

import Link from 'next/link'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { duplicateFlags, listingTitle, type Row } from '@/lib/seller-listing-service'
import { photosWithLinks } from '@/lib/sell-session'
import { publicDescription, STATUS_LABEL, LISTING_STATUSES, DEFAULT_HOLD_DAYS, payoutAt, suggestListPrice, type ListingStatus } from '@/lib/seller-listings'
import ActionForm from '@/components/admin/ActionForm'
import SendBackForm from '@/components/admin/SendBackForm'
import {
  approveListingAction, rejectListingAction, proposeCommissionAction, markCommissionAgreedAction, introduceAction, declineInterestAction,
  releaseHoldAction, confirmSoldAction, approveEditAction, rejectEditAction, deleteListingAction,
} from './actions'

export const dynamic = 'force-dynamic'

const egp = (n: unknown) => (n === null || n === undefined || n === '' ? '—' : `${Math.round(Number(n)).toLocaleString('en-US')} EGP`)
const when = (iso: unknown) => (iso ? new Date(String(iso)).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const inp = 'rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white'
const FILTERS: (ListingStatus | 'needs_you')[] = ['needs_you', ...LISTING_STATUSES.filter((s) => s !== 'draft')]

export default async function AdminListingsPage({ searchParams }: { searchParams: Promise<{ status?: string; open?: string }> }) {
  const { status: filterRaw, open } = await searchParams
  const db = createAdminSupabaseClient()
  const { data, error } = await db.from('seller_listings').select('*').neq('status', 'draft').order('submitted_at', { ascending: false, nullsFirst: false }).limit(300)
  if (error) return <main className="mx-auto max-w-5xl p-6 text-amber-300">The seller tables are not set up yet. Run 20261210_01_seller_marketplace.sql in Supabase first.</main>
  const all = (data as Row[]) ?? []

  const { data: ints } = all.length ? await db.from('seller_interests').select('*').in('listing_id', all.map((l) => String(l.id))).order('created_at', { ascending: false }) : { data: [] }
  const interests = (ints as Row[]) ?? []
  const newInterestsOf = (id: string) => interests.filter((i) => i.listing_id === id && i.status === 'new')
  const needsYou = (l: Row) => ['submitted'].includes(String(l.status)) || !!l.pending_changes || !!l.sold_claimed_at && l.status === 'live' || (l.status === 'live' && newInterestsOf(String(l.id)).length > 0)

  const filter = filterRaw ?? 'needs_you'
  const shown = all.filter((l) => (filter === 'needs_you' ? needsYou(l) : l.status === filter))
  const count = (f: string) => (f === 'needs_you' ? all.filter(needsYou).length : all.filter((l) => l.status === f).length)

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-white">Seller listings</h1>
        <div className="flex gap-3 text-sm"><Link href="/admin/listings/sellers" className="text-purple-300 underline">Sellers</Link><Link href="/admin/listings/commissions" className="text-purple-300 underline">Commissions</Link></div>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin/listings?status=${f}`} className={`rounded-full px-3 py-1.5 text-xs font-bold ${filter === f ? 'bg-purple-600 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'}`}>
            {f === 'needs_you' ? '⚡ Needs you' : STATUS_LABEL[f as ListingStatus]} ({count(f)})
          </Link>
        ))}
      </div>

      {shown.length === 0 && <p className="rounded-xl bg-gray-900 p-6 text-gray-400">Nothing here.</p>}

      <div className="space-y-4">
        {shown.map((l) => {
          const id = String(l.id), status = String(l.status)
          const isOpen = open === id || shown.length === 1
          const myInts = interests.filter((i) => i.listing_id === id)
          return (
            <section key={id} className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-black text-white">{listingTitle(l)}</h2>
                  <p className="text-sm text-gray-400">{STATUS_LABEL[status as ListingStatus]} · {[l.city, l.region].filter(Boolean).join(', ')} · wants {egp(l.asking_net_egp)} · listed {egp(l.list_price_egp)}</p>
                </div>
                <div className="flex flex-wrap gap-1 text-xs font-bold">
                  {l.pending_changes ? <span className="rounded-full bg-sky-500/20 px-2 py-1 text-sky-300">Edit waiting</span> : null}
                  {status === 'live' && newInterestsOf(id).length > 0 ? <span className="rounded-full bg-green-500/20 px-2 py-1 text-green-300">{newInterestsOf(id).length} new interest</span> : null}
                  {l.sold_claimed_at && status === 'live' ? <span className="rounded-full bg-red-500/20 px-2 py-1 text-red-300">Seller says sold</span> : null}
                </div>
                {!isOpen && <Link href={`/admin/listings?status=${filter}&open=${id}`} className="text-sm font-bold text-purple-300 underline">Open</Link>}
              </div>
              {isOpen && <Panel l={l} interests={myInts} />}
            </section>
          )
        })}
      </div>
    </main>
  )
}

async function Panel({ l, interests }: { l: Row; interests: Row[] }) {
  const db = createAdminSupabaseClient()
  const id = String(l.id), status = String(l.status)
  const [photos, flags, events, seller] = await Promise.all([
    photosWithLinks(id),
    duplicateFlags(db, l),
    db.from('seller_listing_events').select('actor, action, note, created_at').eq('listing_id', id).order('created_at', { ascending: false }).limit(30).then((r) => (r.data as Row[]) ?? []),
    l.user_id ? db.from('seller_profiles').select('blocked, blocked_reason, admin_note').eq('user_id', l.user_id as string).maybeSingle().then((r) => r.data as Row | null) : Promise.resolve(null),
  ])
  const pc = l.pending_changes as { fields?: Record<string, unknown> | null; removePhotoIds?: string[] } | null
  const net = Number(l.asking_net_egp) || 0
  const price = Number(l.list_price_egp) || 0

  return (
    <div className="mt-4 space-y-5 border-t border-gray-800 pt-4 text-sm text-gray-300">
      {seller?.blocked ? <p className="rounded-lg bg-red-950/40 p-3 font-bold text-red-300">⛔ This seller is blocked: {String(seller.blocked_reason ?? '')}</p> : null}
      {flags.length > 0 && <ul className="space-y-1 rounded-lg border border-red-700/50 bg-red-950/30 p-3 text-red-200">{flags.map((f) => <li key={f}>⚠️ {f}</li>)}</ul>}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1 rounded-xl bg-gray-950 p-4">
          <p className="font-bold text-white">Seller (private)</p>
          <p>{String(l.contact_name ?? '—')}</p>
          <p>📞 {String(l.contact_phone ?? '—')}</p>
          <p>✉️ {String(l.contact_email ?? '—')}</p>
          <p>Serial: <b className="text-white">{String(l.serial_number ?? '—')}</b></p>
          <p className="text-xs text-gray-500">Terms {String(l.terms_version ?? '—')} accepted {when(l.consented_at)}</p>
          {l.admin_note ? <p className="text-amber-300">Note: {String(l.admin_note)}</p> : null}
        </div>
        <div className="space-y-1 rounded-xl bg-gray-950 p-4">
          <p className="font-bold text-white">Watch</p>
          <p>{[l.brand, l.model, l.reference_no].filter(Boolean).join(' · ')} {l.year ? `· ${l.year}` : ''} · {String(l.condition ?? '')}</p>
          <p className="whitespace-pre-line text-gray-400">{publicDescription(l) || 'No checklist answers (older listing).'}</p>
          <p className="text-xs text-gray-600">This is exactly what buyers will read on the watch page.</p>
          {l.review_note ? <p className="text-amber-300">Last note to seller: {String(l.review_note)}</p> : null}
        </div>
      </div>

      <div>
        <p className="mb-2 font-bold text-white">Photos ({photos.length}) <span className="font-normal text-gray-500">— “On wrist”, “caseback” are never shown on the website</span></p>
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
          {photos.map((p) => (
            <a key={p.id} href={p.url ?? '#'} target="_blank" rel="noreferrer" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.url ? <img src={p.url} alt={p.kind} className="aspect-square w-full rounded-lg object-cover" /> : <div className="aspect-square rounded-lg bg-gray-800" />}
              <span className={`mt-1 block text-center text-[11px] ${p.kind === 'wear' ? 'font-bold text-amber-300' : 'text-gray-500'}`}>{p.kind}{p.pending ? ' (new)' : ''}</span>
            </a>
          ))}
        </div>
      </div>

      {status === 'submitted' && (
        <div className="space-y-4 rounded-xl border border-gray-800 p-4">
          <p className="font-bold text-white">Decide</p>
          <p className="text-gray-400">Seller wants {egp(net)}. At 5% / 10% / 15% commission that is a public price of about {egp(suggestListPrice(net, 5))} / {egp(suggestListPrice(net, 10))} / {egp(suggestListPrice(net, 15))}. Check market prices before you choose.</p>
          <ActionForm action={approveListingAction} label="Approve and publish" tone="go" confirm="Publish this watch on the website?">
            <input type="hidden" name="listing_id" value={id} />
            <label className="text-xs text-gray-400">Public price (EGP)<input name="list_price" inputMode="numeric" defaultValue={suggestListPrice(net, 10)} className={`${inp} mt-1 block w-40`} /></label>
            <label className="text-xs text-gray-400">Private note<input name="admin_note" maxLength={300} className={`${inp} mt-1 block w-56`} /></label>
          </ActionForm>
          <SendBackForm listingId={id} />
          <ActionForm action={rejectListingAction} label="Reject" tone="stop" confirm="Reject this listing? The seller will be told.">
            <input type="hidden" name="listing_id" value={id} />
            <input name="note" required maxLength={400} placeholder="Reason (the seller sees this)" className={`${inp} w-72`} />
          </ActionForm>
        </div>
      )}

      {pc && status === 'live' && (
        <div className="space-y-3 rounded-xl border border-sky-700/50 bg-sky-950/20 p-4">
          <p className="font-bold text-sky-200">The seller changed this live listing. The website still shows the old version.</p>
          {pc.fields ? (
            <table className="w-full text-left text-xs"><thead><tr className="text-gray-500"><th>Field</th><th>Now</th><th>Wanted</th></tr></thead><tbody>
              {Object.entries(pc.fields).filter(([k]) => k !== 'details').filter(([k, v]) => String(v ?? '') !== String((l as Row)[k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] ?? '')).map(([k, v]) => (
                <tr key={k} className="border-t border-gray-800"><td className="py-1 text-gray-400">{k}</td><td>{String((l as Row)[k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] ?? '—')}</td><td className="text-white">{String(v ?? '—')}</td></tr>
              ))}
              {pc.fields.details && JSON.stringify(pc.fields.details) !== JSON.stringify(l.details ?? null) ? (
                <tr className="border-t border-gray-800 align-top"><td className="py-1 text-gray-400">checklist</td><td className="whitespace-pre-line pr-2">{publicDescription({ details: l.details })}</td><td className="whitespace-pre-line text-white">{publicDescription({ details: pc.fields.details })}</td></tr>
              ) : null}
            </tbody></table>
          ) : <p className="text-gray-400">Only photos changed ({(pc.removePhotoIds ?? []).length} to remove, {photos.filter((p) => p.pending).length} new).</p>}
          <ActionForm action={approveEditAction} label="Approve changes" tone="go">
            <input type="hidden" name="listing_id" value={id} />
            <label className="text-xs text-gray-400">Public price (EGP, optional)<input name="list_price" inputMode="numeric" placeholder={String(price || '')} className={`${inp} mt-1 block w-40`} /></label>
          </ActionForm>
          <ActionForm action={rejectEditAction} label="Reject changes" tone="stop">
            <input type="hidden" name="listing_id" value={id} />
            <input name="note" maxLength={300} placeholder="Reason (optional)" className={`${inp} w-72`} />
          </ActionForm>
        </div>
      )}

      {(status === 'live' || status === 'sold') && (
        <div className="rounded-xl bg-gray-950 p-4">
          <p className="font-bold text-white">Commission</p>
          {l.commission_agreed_at ? (
            <p>Agreed: <b className="text-green-300">{String(l.commission_pct)}%</b> by {String(l.commission_agreed_by ?? '')} on {when(l.commission_agreed_at)}. Seller receives {egp(payoutAt(price, Number(l.commission_pct)))} at {egp(price)}.</p>
          ) : status === 'live' ? (
            <div className="space-y-2">
              <p>{l.commission_pct ? `Proposed ${String(l.commission_pct)}%, waiting for the seller.` : 'Not set yet. Introductions are blocked until it is agreed.'}</p>
              <ActionForm action={proposeCommissionAction} label="Propose to seller (email)">
                <input type="hidden" name="listing_id" value={id} />
                <label className="text-xs text-gray-400">% (5 to 15)<input name="pct" inputMode="decimal" defaultValue={String(l.commission_pct ?? 10)} className={`${inp} mt-1 block w-24`} /></label>
              </ActionForm>
              <ActionForm action={markCommissionAgreedAction} label="Mark agreed (we agreed by chat)" tone="go">
                <input type="hidden" name="listing_id" value={id} />
                <label className="text-xs text-gray-400">%<input name="pct" inputMode="decimal" defaultValue={String(l.commission_pct ?? 10)} className={`${inp} mt-1 block w-24`} /></label>
                <input name="note" maxLength={200} placeholder="How you agreed (optional)" className={`${inp} w-64`} />
              </ActionForm>
            </div>
          ) : <p>Not agreed.</p>}
        </div>
      )}

      {status === 'live' && (
        <div className="space-y-3 rounded-xl bg-gray-950 p-4">
          <p className="font-bold text-white">Interested buyers ({interests.length})</p>
          {interests.length === 0 && <p className="text-gray-500">No one yet.</p>}
          {interests.map((i) => (
            <div key={String(i.id)} className="space-y-2 rounded-lg border border-gray-800 p-3">
              <p><b className="text-white">{String(i.buyer_name)}</b> · 📞 {String(i.buyer_phone)} · ✉️ {String(i.buyer_email ?? '—')} · {when(i.created_at)} · <i>{String(i.status)}</i></p>
              <p className="text-gray-400">“{String(i.message)}”</p>
              {i.status === 'new' && (
                <div className="space-y-2">
                  <ActionForm action={introduceAction} label="Introduce both sides" tone="go" confirm="Share the contact details with both sides now?">
                    <input type="hidden" name="interest_id" value={String(i.id)} />
                    <label className="text-xs text-gray-400">Hold (days)<input name="hold_days" inputMode="numeric" defaultValue={DEFAULT_HOLD_DAYS} className={`${inp} mt-1 block w-20`} /></label>
                  </ActionForm>
                  <ActionForm action={declineInterestAction} label="Decline" tone="stop">
                    <input type="hidden" name="interest_id" value={String(i.id)} />
                    <input name="note" maxLength={300} placeholder="Private note (optional)" className={`${inp} w-64`} />
                  </ActionForm>
                </div>
              )}
            </div>
          ))}
          {l.introduced_until && new Date(String(l.introduced_until)) > new Date() ? (
            <ActionForm action={releaseHoldAction} label={`Release hold (until ${when(l.introduced_until)})`}><input type="hidden" name="listing_id" value={id} /></ActionForm>
          ) : null}
        </div>
      )}

      {status === 'live' && (
        <div className="rounded-xl bg-gray-950 p-4">
          <p className="font-bold text-white">Sold? {l.sold_claimed_at ? <span className="text-red-300">The seller says it sold{l.sold_claim_price_egp ? ` for ${egp(l.sold_claim_price_egp)}` : ''}.</span> : null}</p>
          <ActionForm action={confirmSoldAction} label="Confirm sold" tone="go" confirm="Confirm the sale? The listing moves to the Sold Archive.">
            <input type="hidden" name="listing_id" value={id} />
            <label className="text-xs text-gray-400">Real final price (EGP)<input name="price" required inputMode="numeric" defaultValue={String(l.sold_claim_price_egp ?? price)} className={`${inp} mt-1 block w-44`} /></label>
          </ActionForm>
        </div>
      )}

      {status === 'sold' && <p className="rounded-xl bg-gray-950 p-4">Sold {when(l.sold_at)} for <b className="text-white">{egp(l.sold_price_egp)}</b>. Commission {egp(l.commission_egp)} {l.commission_paid_at ? '(paid)' : '(not paid yet)'}. <Link href="/admin/listings/commissions" className="text-purple-300 underline">Ledger</Link></p>}

      <details className="rounded-xl bg-gray-950 p-4"><summary className="cursor-pointer font-bold text-white">History</summary>
        <ul className="mt-2 space-y-1 text-xs text-gray-400">{events.map((e, i) => <li key={i}>{when(e.created_at)} · {String(e.actor)} · {String(e.action)}{e.note ? ` · ${String(e.note)}` : ''}</li>)}</ul>
      </details>

      <ActionForm action={deleteListingAction} label="Delete this listing" tone="stop" confirm="Delete this listing and its photos for good? If the shop product has orders it is hidden instead.">
        <input type="hidden" name="listing_id" value={id} />
      </ActionForm>
    </div>
  )
}
