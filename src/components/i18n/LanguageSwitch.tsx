// src/components/i18n/LanguageSwitch.tsx
// The EN / عربي button. Arabic is remembered on this device. When Arabic is on, the page turns right-to-left and every English text
// that has an Arabic version in lib/i18n-ar.ts is swapped (also for content that appears later, like a cart that loads).
// Going back to English reloads the page, which is the simplest way to restore the original texts.

'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { translateText } from '@/lib/i18n-ar'

const KEY = 'pg_lang'
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt']

function translateTree(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const todo: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = (n as Text).parentElement
    if (!p || ['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE'].includes(p.tagName) || p.closest('[data-no-translate]')) continue
    todo.push(n as Text)
  }
  for (const t of todo) { const ar = translateText(t.data); if (ar && ar !== t.data) t.data = ar }
  if (root instanceof Element) {
    for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) for (const a of ATTRS) { const v = el.getAttribute(a); const ar = v ? translateText(v) : null; if (ar) el.setAttribute(a, ar) }
  }
}

export default function LanguageSwitch({ className = '' }: { className?: string }) {
  const [lang, setLang] = useState<'en' | 'ar'>('en')
  const path = usePathname()

  useEffect(() => {
    if (path?.startsWith('/admin')) return
    let saved = 'en'
    try { saved = localStorage.getItem(KEY) ?? 'en' } catch { /* private mode: stay English */ }
    if (saved !== 'ar') return
    setLang('ar')
    document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'
    translateTree(document.body)
    let queued = false
    const obs = new MutationObserver(() => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => { queued = false; obs.disconnect(); translateTree(document.body); obs.observe(document.body, { childList: true, subtree: true, characterData: true }) })
    })
    obs.observe(document.body, { childList: true, subtree: true, characterData: true })
    return () => obs.disconnect()
  }, [path])

  if (path?.startsWith('/admin')) return null
  const flip = () => { try { localStorage.setItem(KEY, lang === 'ar' ? 'en' : 'ar') } catch { /* ignore */ } window.location.reload() }
  return (
    <button type="button" onClick={flip} data-no-translate className={`rounded-full border border-zinc-700 px-3 py-1 text-xs font-bold text-zinc-300 hover:text-white ${className}`} aria-label="Change language / تغيير اللغة">
      {lang === 'ar' ? 'EN' : 'عربي'}
    </button>
  )
}
