// src/components/home/HeroVideo.tsx
// Full-bleed hero with background video clips (see src/content/hero-videos.ts).
// The poster image (/public/hero/poster.webp) is the LCP element and stays visible until a clip
// is ready, when the clip list is empty, and for reduced-motion or data-saver visitors.

import Image from 'next/image'
import Link from 'next/link'
import HeroMedia from './HeroMedia'
import HeroScroll from './HeroScroll'
import { HERO_CLIPS } from '@/content/hero-videos'
import { HERO_SLIDES } from '@/content/hero-slides'

const TRUST = [
  { label: '100% authentic', sub: 'Sourced from trusted sellers' },
  { label: 'We source it for you', sub: 'Send a model or your budget, we find\u00a0it' },
  { label: 'Delivered in Egypt', sub: 'To your door, 1–2 weeks' },
]

export default function HeroVideo() {
  return (
    <section
      className="relative isolate flex min-h-[92svh] items-end overflow-hidden bg-surface-0"
      aria-labelledby="hero-title"
    >
      <div data-hero-media className="absolute inset-0 will-change-transform">
        {/* Poster is the LCP element: always rendered, preloaded. */}
        <Image
          src="/hero/poster.webp"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />

        {/* Desktop: random crossfading clips (src/content/hero-videos.ts). Phones/slow: pictures (src/content/hero-slides.ts). */}
        <HeroMedia clips={HERO_CLIPS} slides={HERO_SLIDES} />
      </div>

      {/* Scrims: keep text readable on any frame of the video */}
      <div className="absolute inset-0 bg-gradient-to-t from-surface-0 via-surface-0/70 to-surface-0/20" />
      <div className="absolute inset-0 bg-gradient-to-r from-surface-0/80 via-surface-0/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-surface-0 to-transparent" />

      <div data-hero-text className="container-x relative z-10 pb-16 pt-40 md:pb-20">
        <div className="hero-reveal max-w-3xl">
          <h1 id="hero-title" className="text-balance text-5xl font-black leading-[1.02] tracking-tight text-white sm:text-6xl lg:text-7xl">
            Running watches from Europe, delivered in Egypt.
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-strong md:text-lg">
            Premium running watches, heart rate monitors and accessories, sourced globally,
            priced fairly and hand-delivered to your door anywhere in Egypt.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/products" className="btn-primary">Browse products</Link>
            <Link href="/request-product" className="btn-ghost">Request a product</Link>
          </div>

          {/* The three facts as plain lines: no card, no capitals */}
          <dl className="mt-12 grid max-w-3xl grid-cols-1 gap-y-4 border-t border-line-strong pt-6 sm:grid-cols-3 sm:gap-x-8">
            {TRUST.map((t) => (
              <div key={t.label}>
                <dt className="text-sm font-semibold text-white">{t.label}</dt>
                <dd className="mt-1 text-sm text-muted">{t.sub}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <HeroScroll />
    </section>
  )
}
