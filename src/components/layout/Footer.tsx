// src/components/layout/Footer.tsx

'use client'

import Image from 'next/image'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import NewsletterSignup from '@/components/newsletter/NewsletterSignup'
import { TOUR_START_EVENT } from '@/lib/tour'

const navLinks = [
  { label: 'Products', href: '/products' },
  { label: 'Hot Deals', href: '/deals' },
  { label: 'Brands', href: '/brands' },
  { label: 'Sold Archive', href: '/sold' },
  { label: 'Request Product', href: '/request-product' },
  { label: 'Marketplace', href: '/marketplace' },
  { label: 'Sell Your Watch', href: '/sell' },
  { label: 'Track Order', href: '/track-order' },
  { label: 'Wishlist', href: '/wishlist' },
  { label: 'Blog', href: '/blog' },
  { label: 'FAQ', href: '/faq' },
]

const accountLinks = [
  { label: 'Login', href: '/auth/login' },
  { label: 'Sign Up', href: '/auth/signup' },
  { label: 'My Account', href: '/account' },
]

export default function Footer() {
  const pathname = usePathname()
  if (pathname?.startsWith('/admin')) return null

  // The homepage has its own large newsletter section, so the footer copy is hidden
  // there. Every other page shows the newsletter form exactly once, here.
  const showNewsletter = pathname !== '/'

  return (
    <footer className="mt-0 w-full border-t border-line bg-surface-1">
      <div className="mx-auto max-w-6xl px-6 py-14">
        {showNewsletter && (
          <div className="mb-12">
            <NewsletterSignup source="footer" compact />
          </div>
        )}

        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="flex flex-col gap-4 md:col-span-1">
            <Link href="/" className="inline-flex w-fit items-center">
              <Image
                src="/hero/pulsegear-logo-tight.png"
                alt="Pulse Gear"
                width={846}
                height={529}
                className="h-20 w-auto object-contain object-left"

              />
            </Link>

            <p className="max-w-xs text-sm leading-relaxed text-gray-400">
              Egypt&apos;s home for serious runners. We source, ship, and deliver the gear you
              actually want to train and race with.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-white">
              Navigation
            </h3>

            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm text-gray-400 transition-colors duration-200 hover:text-white"
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-white">
              Account
            </h3>

            {accountLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm text-gray-400 transition-colors duration-200 hover:text-white"
              >
                {link.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event(TOUR_START_EVENT))}
              className="text-left text-sm text-gray-400 transition-colors duration-200 hover:text-white"
            >
              Take a tour
            </button>
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-white">
              Get in Touch
            </h3>

            <a
              href="https://wa.me/+201205322444"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-gray-400 transition-colors duration-200 hover:text-white"
            >
              WhatsApp Us
            </a>

            <a
              href="https://instagram.com/pulsegear_egypt"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-gray-400 transition-colors duration-200 hover:text-white"
            >
              Instagram
            </a>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 md:flex-row">
          <p className="text-xs text-gray-500">
            © {new Date().getFullYear()} Pulse Gear Egypt. All rights reserved.
          </p>

          <p className="text-xs text-gray-500">Built for runners. Powered by passion.</p>
        </div>
      </div>
    </footer>
  )
}