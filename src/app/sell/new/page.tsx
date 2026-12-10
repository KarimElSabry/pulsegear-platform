// src/app/sell/new/page.tsx
// Start a new listing. Needs a logged-in customer with a confirmed email.

import type { Metadata } from 'next'
import Link from 'next/link'
import ListingWizard from '@/components/sell/ListingWizard'
import { profileDefaults, userOrLogin } from '@/lib/sell-session'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Add your watch', robots: { index: false } }

export default async function NewListingPage() {
  const user = await userOrLogin('/sell/new')
  if (!user.confirmed) return <ConfirmEmail />
  const defaults = await profileDefaults(user.id)
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Link href="/sell" className="text-sm text-zinc-400 hover:text-white">← How selling works</Link>
      <h1 className="mb-6 mt-3 text-3xl font-black text-white">Add your watch</h1>
      <ListingWizard listingId={null} initial={{}} photos={[]} live={false} reviewNote={null} defaults={defaults} />
    </main>
  )
}

export function ConfirmEmail() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="text-4xl">✉️</p>
      <h1 className="mt-3 text-2xl font-black text-white">Please confirm your email first</h1>
      <p className="mt-2 text-zinc-400">Open the email we sent when you signed up and press the confirmation link. Then come back here. This keeps the marketplace safe for everyone.</p>
      <Link href="/account" className="mt-6 inline-block rounded-xl bg-red-600 px-6 py-3 font-bold text-white hover:bg-red-700">My account</Link>
    </main>
  )
}
