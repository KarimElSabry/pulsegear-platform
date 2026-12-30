'use client'

import { useActionState } from 'react'
import { saveAnnouncementAction } from './actions'
import { MAX_ANNOUNCEMENT, type Announcement } from '@/lib/announcement'

const box = 'mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-sm text-white'

export default function AnnouncementForm({ initial }: { initial: Announcement }) {
  const [result, action, busy] = useActionState(saveAnnouncementAction, null)
  return (
    // key: after saving, React resets the form; the values come back from the server
    <form action={action} key={JSON.stringify(initial)} className="mt-6 space-y-4">
      <label className="block text-sm text-zinc-300">English
        <textarea name="text_en" rows={5} maxLength={MAX_ANNOUNCEMENT} defaultValue={initial.text_en} className={box} />
      </label>
      <label className="block text-sm text-zinc-300">Arabic (optional)
        <textarea name="text_ar" dir="rtl" rows={5} maxLength={MAX_ANNOUNCEMENT} defaultValue={initial.text_ar} className={box} />
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-200">
        <input type="checkbox" name="active" defaultChecked={initial.active} /> Show it on the site
      </label>
      <button disabled={busy} className="rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-black disabled:opacity-60">{busy ? 'Saving…' : 'Save'}</button>
      {result && <p role="status" className={`text-sm ${result.ok ? 'text-green-400' : 'text-red-300'}`}>{result.message}</p>}
    </form>
  )
}
