// src/app/confirm-delivery/[token]/SignReceipt.tsx
// The signing form: full name, a box to sign in with a finger or mouse, a tick, and the button. No library: a plain canvas.

'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { signReceipt, type SignState } from './actions'

export default function SignReceipt({ token, consentText }: { token: string; consentText: string }) {
  const [state, action, pending] = useActionState<SignState, FormData>(signReceipt, null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const [signature, setSignature] = useState('')

  const clear = () => {
    const c = canvas.current; const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height) // white paper, so the saved picture is readable anywhere
    ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    setSignature('')
  }
  useEffect(clear, [])

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current!; const r = c.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }
  }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const ctx = canvas.current!.getContext('2d')!; const p = point(e)
    drawing.current = true; ctx.beginPath(); ctx.moveTo(p.x, p.y)
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const ctx = canvas.current!.getContext('2d')!; const p = point(e)
    ctx.lineTo(p.x, p.y); ctx.stroke()
  }
  const up = () => { if (drawing.current) { drawing.current = false; setSignature(canvas.current!.toDataURL('image/png')) } }

  return (
    <form action={action} className="mt-8 space-y-5 text-left">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="signature" value={signature} />
      <div>
        <label htmlFor="name" className="block text-sm font-bold text-white">Your full name · الاسم بالكامل</label>
        <input id="name" name="name" required minLength={3} maxLength={80} autoComplete="name"
          className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-white focus:border-red-500 focus:outline-none" />
      </div>
      <div>
        <div className="flex items-center justify-between">
          <span id="sign-label" className="text-sm font-bold text-white">Sign here · وقّع هنا</span>
          <button type="button" onClick={clear} className="text-sm text-zinc-400 underline hover:text-white">Clear · امسح</button>
        </div>
        <canvas ref={canvas} width={600} height={220} aria-labelledby="sign-label" role="img"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="mt-1 h-44 w-full touch-none rounded-xl border border-zinc-700 bg-white" />
        <p className="mt-1 text-xs text-zinc-500">Use your finger on a phone, or the mouse on a computer.</p>
      </div>
      <label className="flex items-start gap-3 text-sm text-zinc-200">
        <input type="checkbox" name="consent" required className="mt-1 h-5 w-5 shrink-0" />
        <span>{consentText}<span className="mt-1 block text-zinc-400" dir="rtl">أقر بأنني استلمت المنتجات المذكورة أعلاه من Pulse Gear Egypt، وأوافق على حفظ هذا الإقرار كإثبات للاستلام.</span></span>
      </label>
      {state?.error && <p role="alert" className="rounded-xl border border-red-800 bg-red-900/20 px-4 py-3 text-sm text-red-200">{state.error}</p>}
      <button type="submit" disabled={pending || !signature}
        className="w-full rounded-full bg-red-600 px-8 py-4 text-lg font-black text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">
        {pending ? 'Saving…' : 'I received my order · استلمت الطلب'}
      </button>
      <p className="text-xs text-zinc-500">Sign only after the product is in your hands. We save your name, signature, the date and time, and your device&apos;s network address as proof of delivery. Something wrong with the order? Do not sign; message us instead.</p>
    </form>
  )
}
