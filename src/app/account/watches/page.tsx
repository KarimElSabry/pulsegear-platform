// src/app/account/watches/page.tsx
// "My watches": the signed-in seller's own listings, their status, what we asked for, the commission to agree, and who is interested
// (only a count: buyer details are shared by Pulse Gear, never shown here). Reads with the service role, filtered by the session's user id.

import Link from 'next/link'
import { createAdminSupabaseClient } from '@/lib/supabase'
import AccountTabs from '@/components/account/AccountTabs'
import WatchActions from '@/components/sell/WatchActions'
import { photosWithLinks, userOrLogin } from '@/lib/sell-session'
import { listingTitle, type Row } from '@/lib/seller-listing-service'
import { STATUS_LABEL, REMIND_AFTER_DAYS, payoutAt, payoutRange, type ListingStatus } from '@/lib/seller-listings'

export const dynamic = 'force-dynamic'

const fmtDate = (iso: unknown) => (iso ? new Date(String(iso)).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', year: 'numeric' }) : '')
const egp = (n: unknown) => `${Math.round(Number(n)).toLocaleString('en-US')} EGP`
const TONE: Record<string, string> = {
  draft: 'bg-zinc-700 text-zinc-200', submitted: 'bg-amber-500/20 text-amber-300', needs_changes: 'bg-red-500/20 text-red-300', rejected: 'bg-zinc-700 text-zinc-300',
  live: 'bg-green-500/20 text-green-300', withdrawn: 'bg-zinc-700 text-zinc-300', sold: 'bg-sky-500/20 text-sky-300', expired: 'bg-zinc-700 text-zinc-300',
}

/** The five steps a seller cares about, and how far this listing got. */
function progress(l: Row, interests: number): { label: string; done: boolean }[] {
  const s = String(l.status)
  const sent = s !== 'draft'
  const live = ['live', 'sold', 'expired'].includes(s) || !!l.live_at
  return [
    { label: 'Sent', done: sent },
    { label: 'Reviewed', done: !!l.reviewed_at && s !== 'needs_changes' && s !== 'submitted' },
    { label: 'Live', done: live },
    { label: 'Interest', done: interests > 0 },
    { label: 'Sold', done: s === 'sold' },
  ]
}

export default async function MyWatchesPage() {
  const user = await userOrLogin('/account/watches')
  const db = createAdminSupabaseClient()
  const { data, error } = await db.from('seller_listings').select('*').eq('user_id', user.id).order('created_at', { ascending: false })
  const notReady = !!error && /seller_listings|PGRST205|42P01/.test(error.message)
  const listings = (data as Row[]) ?? []

  const counts = new Map<string, number>()
  if (listings.length) {
    const { data: ints } = await db.from('seller_interests').select('listing_id, status').in('listing_id', listings.map((l) => String(l.id)))
    for (const i of (ints as Row[]) ?? []) if (i.status !== 'declined') counts.set(String(i.listing_id), (counts.get(String(i.listing_id)) ?? 0) + 1)
  }
  const photos = new Map<string, string | null>()
  await Promise.all(listings.slice(0, 20).map(async (l) => { photos.set(String(l.id), (await photosWithLinks(String(l.id), true))[0]?.url ?? null) }))

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-black text-white">My account</h1>
      <AccountTabs />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black text-white">My watches</h2>
        <Link href="/sell/new" className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700">+ Add a watch</Link>
      </div>

      {notReady && <p className="rounded-xl bg-amber-950/30 p-4 text-sm text-amber-200">Selling is not switched on yet. Please check back soon.</p>}
      {!notReady && !user.confirmed && <p className="mb-4 rounded-xl bg-amber-950/30 p-4 text-sm text-amber-200">Please confirm your email address (open the email we sent you) before you can send a listing.</p>}

      {!notReady && listings.length === 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center">
          <p className="text-4xl">⌚</p>
          <p className="mt-2 font-bold text-white">You have not added a watch yet</p>
          <p className="mt-1 text-sm text-zinc-400">Sell your Garmin, Polar or Coros through us. Free to list, commission only if it sells.</p>
          <Link href="/sell" className="mt-4 inline-block text-sm font-bold text-red-400 underline">How it works</Link>
        </div>
      )}

      <div className="space-y-5">
        {listings.map((l) => {
          const id = String(l.id), status = String(l.status) as ListingStatus
          const n = counts.get(id) ?? 0
          const price = l.list_price_egp ? Number(l.list_price_egp) : null
          const pct = l.commission_pct === null || l.commission_pct === undefined ? null : Number(l.commission_pct)
          const hold = l.introduced_until && new Date(String(l.introduced_until)) > new Date()
          const confirmed = new Date(String(l.last_confirmed_at ?? l.live_at ?? l.created_at))
          const askToConfirm = status === 'expired' || (status === 'live' && (Date.now() - confirmed.getTime()) / 86_400_000 >= REMIND_AFTER_DAYS - 7)
          const thumb = photos.get(id)
          return (
            <article key={id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <div className="flex gap-4">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-zinc-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-2xl">⌚</div>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-lg font-black text-white">{l.brand || l.model ? listingTitle(l) : 'Untitled watch'}</h3>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[status]}`}>{STATUS_LABEL[status]}</span>
                    {l.pending_changes ? <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-xs font-bold text-sky-300">Changes waiting for approval</span> : null}
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">
                    {[l.city, l.region].filter(Boolean).join(', ')}{price ? ` · listed at ${egp(price)}` : l.asking_net_egp ? ` · you want ${egp(l.asking_net_egp)}` : ''}
                  </p>
                </div>
              </div>

              <ol className="mt-4 flex gap-1 text-[11px] font-bold" aria-label="Progress">
                {progress(l, n).map((p) => (<li key={p.label} className={`flex-1 rounded-full px-2 py-1 text-center ${p.done ? 'bg-green-600/25 text-green-300' : 'bg-zinc-950 text-zinc-600'}`}>{p.done ? '✓ ' : ''}{p.label}</li>))}
              </ol>

              {status === 'needs_changes' && l.review_note ? (
                <div className="mt-4 rounded-xl border border-amber-600/40 bg-amber-950/30 p-4 text-sm text-amber-200"><p className="font-bold">What we need you to fix:</p><p className="mt-1 whitespace-pre-line">{String(l.review_note)}</p></div>
              ) : null}
              {status === 'rejected' && l.review_note ? <p className="mt-4 rounded-xl bg-zinc-950 p-4 text-sm text-zinc-300">Reason: {String(l.review_note)}</p> : null}
              {status === 'submitted' && <p className="mt-4 text-sm text-zinc-400">We received it on {fmtDate(l.submitted_at)} and will review it within a day or two. We will email you.</p>}

              {status === 'live' && (
                <div className="mt-4 space-y-3 text-sm">
                  {n > 0 && (
                    <div className="rounded-xl border border-green-700/40 bg-green-950/30 p-4 text-green-200">
                      <p className="font-bold">🙋 {n === 1 ? 'Someone is' : `${n} people are`} interested in your watch</p>
                      <p className="mt-1 text-green-300/80">Pulse Gear is checking that the interest is real and serious. We will share the details with you once we confirm it, and connect you with the buyer.</p>
                    </div>
                  )}
                  {hold ? <p className="rounded-xl bg-zinc-950 p-3 text-zinc-300">A buyer has been introduced to you. Your watch is on hold until {fmtDate(l.introduced_until)}. Tell us as soon as you have news.</p> : null}
                  {l.sold_claimed_at ? <p className="rounded-xl bg-zinc-950 p-3 text-zinc-300">You told us it is sold. We will confirm it with you shortly.</p> : null}
                  <div className="rounded-xl bg-zinc-950 p-4 text-zinc-300">
                    {pct === null ? (
                      <><p className="font-bold text-white">Commission: to be agreed</p><p className="mt-1">Between 5% and 15% of the final price, agreed with you soon and before we share any buyer details.{price ? ` At ${egp(price)} you would receive between ${egp(payoutRange(price).min)} and ${egp(payoutRange(price).max)}.` : ''}</p></>
                    ) : l.commission_agreed_at ? (
                      <><p className="font-bold text-white">Commission agreed: {pct}%</p>{price ? <p className="mt-1">If it sells at {egp(price)} you receive {egp(payoutAt(price, pct))}.</p> : null}</>
                    ) : (
                      <><p className="font-bold text-white">We propose a commission of {pct}%</p>{price ? <p className="mt-1">If it sells at {egp(price)} you would receive {egp(payoutAt(price, pct))}. Please agree so we can share buyer details when someone is serious.</p> : null}</>
                    )}
                  </div>
                </div>
              )}

              {status === 'sold' && (
                <p className="mt-4 rounded-xl bg-sky-950/30 p-4 text-sm text-sky-200">Sold on {fmtDate(l.sold_at)} for {egp(l.sold_price_egp)}.{l.commission_egp ? ` Commission: ${egp(l.commission_egp)}.` : ''} Thank you!</p>
              )}

              <div className="mt-4">
                <WatchActions id={id} status={status} commissionPct={pct} commissionAgreed={!!l.commission_agreed_at} askToConfirm={askToConfirm} soldClaimed={!!l.sold_claimed_at} editable={['draft', 'needs_changes', 'submitted', 'live'].includes(status)} />
              </div>
            </article>
          )
        })}
      </div>
    </main>
  )
}
