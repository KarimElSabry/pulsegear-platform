// src/lib/gsap.ts
// One place that loads GSAP and its plugins for the browser. Import from here, never from 'gsap' directly, so plugins are registered once.
'use client'

import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { useGSAP } from '@gsap/react'

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText)

// Pictures and carousels change the page height after it loads; ScrollTrigger must measure again or a block low on the page could stay hidden.
if (typeof window !== 'undefined' && 'ResizeObserver' in window) {
  const again = gsap.delayedCall(0.2, () => ScrollTrigger.refresh()).pause()
  new ResizeObserver(() => again.restart(true)).observe(document.body)
}

export { gsap, ScrollTrigger, SplitText, useGSAP }
