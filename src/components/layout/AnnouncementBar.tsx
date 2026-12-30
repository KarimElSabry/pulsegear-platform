// One still line above the menu (no moving ticker: it has to be readable). Arabic readers get the Arabic text when there is one.
import { createAdminSupabaseClient } from '@/lib/supabase'
import { readAnnouncement } from '@/lib/announcement'
import HideOnAdmin from '@/components/layout/HideOnAdmin'

export default async function AnnouncementBar() {
  let a = null
  try { a = await readAnnouncement(createAdminSupabaseClient()) } catch { /* the site must load without it */ }
  if (!a?.active || !a.text_en) return null
  return (
    <HideOnAdmin>
      <aside aria-label="Announcement" data-no-translate className="border-b border-line bg-amber-300 px-4 py-2 text-center text-sm font-medium text-black">
        <p className={a.text_ar ? '[[lang=ar]_&]:hidden' : ''} lang="en" dir="ltr">{a.text_en}</p>
        {a.text_ar && <p className="hidden [[lang=ar]_&]:block" lang="ar" dir="rtl">{a.text_ar}</p>}
      </aside>
    </HideOnAdmin>
  )
}
