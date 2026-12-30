// src/app/admin/AdminNav.tsx

'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import LogoutButton from './LogoutButton'

// Grouped by the job you are doing. (Online orders, deals and checkouts all live inside Orders.)
const NAV_GROUPS: { title: string; links: { href: string; label: string }[] }[] = [
  { title: 'Shop', links: [
    { href: '/admin', label: '➕ Add Product' }, { href: '/admin/products', label: '📦 Manage Products' }, { href: '/admin/inventory', label: '📦 Stock' },
    { href: '/admin/pricing', label: '💶 Pricing' }, { href: '/admin/discounts', label: '🏷️ Discount Codes' }, { href: '/admin/campaigns', label: '🔥 Campaigns' } ] },
  { title: 'Customers', links: [
    { href: '/admin/orders', label: '🚚 Orders' }, { href: '/admin/receipts', label: '✍️ Receipts' }, { href: '/admin/reservations', label: '📋 Reservations' }, { href: '/admin/requests', label: '📝 Requests' },
    { href: '/admin/listings', label: '🤝 Seller Listings' }, { href: '/admin/follow-ups', label: '📣 Follow-ups' }, { href: '/admin/audience', label: '👥 Audience' } ] },
  { title: 'Money', links: [
    { href: '/admin/analytics', label: '📊 Analytics' }, { href: '/admin/analytics/sales-performance', label: '💹 Sales Performance' }, { href: '/admin/analytics/reports', label: '📑 Reports' },
    { href: '/admin/milestones', label: '🏆 Milestones' }, { href: '/admin/tax', label: '🧾 Tax' } ] },
  { title: 'Site', links: [
    { href: '/admin/announcement', label: '📢 Announcement' }, { href: '/admin/analytics/traffic', label: '🌐 Traffic' }, { href: '/admin/health', label: '🩺 Health' } ] },
]

export default function AdminNav() {
  const pathname = usePathname()

  return (
    <nav className="bg-gray-900 border-b border-gray-800 px-6 py-4 sticky top-0 z-50">
      <div className="max-w-6xl mx-auto flex items-center gap-6 flex-wrap">

        {/* Brand */}
        <span className="text-purple-400 font-bold text-lg">🛠️ Admin</span>

        {/* Nav groups */}
        {NAV_GROUPS.map((g) => (
          <div key={g.title} className="flex items-center gap-3 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-widest text-gray-600">{g.title}</span>
            {g.links.map(({ href, label }) => {
              const isActive = pathname === href || (href !== '/admin' && pathname.startsWith(href + '/') && !g.links.some((l) => l.href !== href && l.href.length > href.length && pathname.startsWith(l.href)))
              return (
                <Link key={href} href={href} className={`text-sm transition ${isActive ? 'text-white font-semibold border-b-2 border-purple-500 pb-0.5' : 'text-gray-400 hover:text-white'}`}>
                  {label}
                </Link>
              )
            })}
          </div>
        ))}

        {/* Back to Site */}
        <Link
          href="/"
          className="text-gray-400 hover:text-white text-sm transition ml-auto"
        >
          ← Back to Site
        </Link>

        {/* Logout */}
        <LogoutButton />

      </div>
    </nav>
  )
}