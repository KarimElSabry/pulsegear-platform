// src/components/admin/ActionForm.tsx
// A small form wrapper for the owner's buttons: runs a server action, shows its answer, and asks "are you sure?" when needed.

'use client'

import { useActionState } from 'react'

type Result = { ok: boolean; message: string } | null
type Action = (prev: Result, f: FormData) => Promise<{ ok: boolean; message: string }>

export default function ActionForm({ action, label, tone = 'neutral', confirm, className = '', children }: {
  action: Action; label: string; tone?: 'go' | 'stop' | 'neutral'; confirm?: string; className?: string; children?: React.ReactNode
}) {
  const [res, run, pending] = useActionState<Result, FormData>((prev, f) => action(prev, f), null)
  const color = tone === 'go' ? 'bg-green-600 hover:bg-green-700' : tone === 'stop' ? 'bg-red-600 hover:bg-red-700' : 'bg-gray-700 hover:bg-gray-600'
  return (
    <form action={run} onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault() }} className={`flex flex-wrap items-end gap-2 ${className}`}>
      {children}
      <button disabled={pending} className={`rounded-lg px-4 py-2 text-sm font-bold text-white disabled:opacity-50 ${color}`}>{pending ? 'Working…' : label}</button>
      {res && <span role="status" className={`w-full text-sm ${res.ok ? 'text-green-400' : 'text-red-400'}`}>{res.message}</span>}
    </form>
  )
}
