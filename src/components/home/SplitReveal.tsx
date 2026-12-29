// src/components/home/SplitReveal.tsx
// A headline whose words rise in one after the other when you scroll to it (GSAP SplitText). Used once, on the "Request a product" band.
// Without JavaScript, above the fold, or with reduced motion, it is a normal headline.
'use client'

import { useRef } from 'react'
import { gsap, SplitText, useGSAP } from '@/lib/gsap'

export default function SplitReveal({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useGSAP(() => {
    const el = ref.current
    if (!el) return
    gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return
      // In Arabic the sentence is swapped as one text (LanguageSwitch); cutting it into words would leave it in English.
      try { if (localStorage.getItem('pg_lang') === 'ar') return } catch { return }
      const split = SplitText.create(el, { type: 'words' }) // keeps the full sentence for screen readers
      gsap.from(split.words, { yPercent: 40, autoAlpha: 0, duration: 0.6, ease: 'power3.out', stagger: 0.04, scrollTrigger: { trigger: el, start: 'top 85%', once: true } })
      return () => split.revert()
    })
  }, { scope: ref })
  return <h2 ref={ref} className={className}>{children}</h2>
}
