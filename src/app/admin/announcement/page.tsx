import { createAdminSupabaseClient } from '@/lib/supabase'
import { readAnnouncement, SUGGESTED } from '@/lib/announcement'
import AnnouncementForm from './AnnouncementForm'

export const dynamic = 'force-dynamic'

export default async function AnnouncementPage() {
  const saved = await readAnnouncement(createAdminSupabaseClient())
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-black text-white">Announcement line</h1>
      <p className="mt-2 text-sm text-zinc-400">A scrolling news line above the menu on every page. Press Enter to add another item: each line is shown as its own news. Untick the box to remove it.</p>
      <AnnouncementForm initial={saved ?? SUGGESTED} />
    </main>
  )
}
