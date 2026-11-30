// src/components/promotions/CampaignBar.tsx

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useLiveCampaigns } from '@/components/promotions/PromotionsProvider'
import { cairoDateDots } from '@/lib/promotions'
import { barHeadline, bestPercent, campaignsKey } from '@/lib/campaign-summary'

/** A thin strip above the menu while a campaign is live: name, best discount, end date. Can be closed for the visit. */
export default function CampaignBar() {
  const pathname = usePathname()
  const campaigns = useLiveCampaigns()
  const [closedFor, setClosedFor] = useState<string | null>(null)

  useEffect(() => {
    try { const v = sessionStorage.getItem('pg_campaign_bar_closed'); if (v) setClosedFor(v) } catch { /* ignore */ }
  }, [])

  const key = campaignsKey(campaigns)
  if (campaigns.length === 0 || closedFor === key || pathname?.startsWith('/admin')) return null
  const close = () => {
    setClosedFor(key)
    try { sessionStorage.setItem('pg_campaign_bar_closed', key) } catch { /* ignore */ }
  }
  // with one campaign show its end date; with several the dates differ, so leave it out
  const ends = campaigns.length === 1 ? campaigns[0].endsAt : null

  return (
    <div className="relative bg-red-600 px-10 py-2 text-center text-sm font-semibold text-white">
      <Link href="/deals" className="hover:underline">
        🔥 {barHeadline(campaigns)} · up to {bestPercent(campaigns)}% off{ends ? ` · until ${cairoDateDots(ends)}` : ''} <span className="ml-1 underline">Shop now →</span>
      </Link>
      <button onClick={close} aria-label="Close" className="absolute right-3 top-1/2 -translate-y-1/2 text-lg leading-none text-white/80 hover:text-white">×</button>
    </div>
  )
}
