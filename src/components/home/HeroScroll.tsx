// src/components/home/HeroScroll.tsx
// As you scroll away from the hero, the video drifts slower than the page and the text fades out (GSAP scrub).
// Computers and tablets only, and never for visitors who prefer reduced motion. Renders nothing itself.
'use client'

import { useRef } from 'react'
import { gsap, useGSAP } from '@/lib/gsap'

export default function HeroScroll() {
  const ref = useRef<HTMLSpanElement>(null)
  useGSAP(() => {
    const section = ref.current?.closest('section')
    if (!section) return
    gsap.matchMedia().add('(prefers-reduced-motion: no-preference) and (min-width: 768px)', () => {
      gsap.timeline({ scrollTrigger: { trigger: section, start: 'top top', end: 'bottom top', scrub: true } })
        .to(section.querySelector('[data-hero-media]'), { yPercent: 12, ease: 'none' }, 0)
        .to(section.querySelector('[data-hero-text]'), { y: -48, autoAlpha: 0.15, ease: 'none' }, 0)
    })
  })
  return <span ref={ref} hidden />
}
