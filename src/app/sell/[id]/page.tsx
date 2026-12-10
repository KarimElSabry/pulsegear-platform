// src/app/sell/[id]/page.tsx
// Continue a draft, fix a listing we sent back, or edit a live one (live edits wait for approval).

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import ListingWizard from '@/components/sell/ListingWizard'
import { ConfirmEmail } from '../new/page'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { formOf, ownListing, photosWithLinks, profileDefaults, userOrLogin } from '@/lib/sell-session'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Edit your watch', robots: { index: false } }

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const user = await userOrLogin(`/sell/${id}`)
  if (!user.confirmed) return <ConfirmEmail />
  const listing = await ownListing(createAdminSupabaseClient(), user.id, id)
  if (!listing) notFound()
  const status = String(listing.status)
  if (!['draft', 'needs_changes', 'submitted', 'live'].includes(status)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-black text-white">This listing is closed</h1>
        <Link href="/account/watches" className="mt-6 inline-block rounded-xl bg-red-600 px-6 py-3 font-bold text-white hover:bg-red-700">My watches</Link>
      </main>
    )
  }
  const [photos, defaults] = await Promise.all([photosWithLinks(id), profileDefaults(user.id)])
  const pending = listing.pending_changes as { fields?: Record<string, unknown> } | null
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Link href="/account/watches" className="text-sm text-zinc-400 hover:text-white">← My watches</Link>
      <h1 className="mb-6 mt-3 text-3xl font-black text-white">{status === 'live' ? 'Edit your live watch' : 'Your watch'}</h1>
      {status === 'submitted' && <p className="mb-4 rounded-xl bg-amber-950/30 p-3 text-sm text-amber-200">This listing is under review. You can still improve it: we will see the latest version.</p>}
      <ListingWizard
        listingId={id}
        initial={status === 'live' && pending?.fields ? (pending.fields as never) : formOf(listing)}
        photos={photos}
        live={status === 'live'}
        submitted={status === 'submitted'}
        reviewNote={(listing.review_note as string | null) ?? null}
        defaults={defaults}
      />
    </main>
  )
}
