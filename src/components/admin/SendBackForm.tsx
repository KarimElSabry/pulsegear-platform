// src/components/admin/SendBackForm.tsx
// "Send back for changes": tick the reasons (they become a checklist in the email) and add a note.

'use client'

import { useActionState } from 'react'
import { requestChangesAction } from '@/app/admin/listings/actions'

export const SEND_BACK_REASONS = [
  'Please add a photo of the watch worn on your wrist (required).',
  'Please add a clear photo of the dial.',
  'Please add a photo of the case back with the serial number.',
  'The photos are blurry or too dark. Please retake them in daylight.',
  'Please add more detail to the description (condition, scratches, what is included).',
  'Please remove phone numbers, links or social handles from the text. We share contacts for you.',
  'Please check the model and reference number.',
  'The price you want looks too high or too low for this model. Please review it.',
]

export default function SendBackForm({ listingId }: { listingId: string }) {
  const [res, run, pending] = useActionState<{ ok: boolean; message: string } | null, FormData>((p, f) => requestChangesAction(p, f), null)
  return (
    <form action={run} className="space-y-2">
      <input type="hidden" name="listing_id" value={listingId} />
      {SEND_BACK_REASONS.map((r) => (
        <label key={r} className="flex gap-2 text-sm text-gray-300"><input type="checkbox" name="reason" value={r} className="mt-1" />{r}</label>
      ))}
      <textarea name="note" rows={2} maxLength={500} placeholder="Anything else to tell the seller (optional)" className="w-full rounded-lg border border-gray-700 bg-gray-800 p-2 text-sm text-white" />
      <button disabled={pending} className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-50">{pending ? 'Sending…' : 'Send back for changes'}</button>
      {res && <p role="status" className={`text-sm ${res.ok ? 'text-green-400' : 'text-red-400'}`}>{res.message}</p>}
    </form>
  )
}
