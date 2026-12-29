// src/components/ScrollReveal.tsx
// Blocks arrive as you scroll to them: the heading first, then the cards of a grid one after the other (GSAP ScrollTrigger).
// Progressive by design:
//  - Server HTML and no-JS visitors see the content normally (nothing is hidden).
//  - Only blocks BELOW the fold are hidden after hydration, and shown once when they scroll into view.
//  - Visitors who prefer reduced motion get no movement at all.
'use client'

import { useRef } from 'react'
import { gsap, ScrollTrigger, useGSAP } from '@/lib/gsap'

export default function ScrollReveal({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode
  className?: string
  delay?: number
}) {
  const ref = useRef<HTMLDivElement>(null)

  useGSAP(() => {
    const el = ref.current
    if (!el) return
    gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return // already in view
      // a grid shows its cards one by one; anything else moves as one block
      const items = Array.from(el.children).flatMap((c) => (c.classList.contains('grid') ? Array.from(c.children) : [c]))
      gsap.set(items, { autoAlpha: 0, y: 24 })
      ScrollTrigger.create({
        trigger: el, start: 'top 88%', once: true,
        onEnter: () => gsap.to(items, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', stagger: 0.06, delay, clearProps: 'transform,opacity,visibility' }),
      })
    })
  }, { scope: ref })

  return <div ref={ref} className={className}>{children}</div>
}
