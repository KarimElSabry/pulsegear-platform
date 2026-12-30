// The news line above the menu: a label and the text scrolling past. Pauses while pointed at or pressed; stands still for people who turned motion off.
// Arabic readers get the Arabic text when there is one, scrolling the other way.
import { createAdminSupabaseClient } from '@/lib/supabase'
import { readAnnouncement } from '@/lib/announcement'
import HideOnAdmin from '@/components/layout/HideOnAdmin'
import NewsTicker from '@/components/layout/NewsTicker'

export default async function AnnouncementBar() {
  let a = null
  try { a = await readAnnouncement(createAdminSupabaseClient()) } catch { /* the site must load without it */ }
  if (!a?.active || !a.text_en) return null
  return (
    <HideOnAdmin>
      <aside aria-label="Announcement" data-no-translate className="border-b border-line bg-amber-300 text-sm font-medium text-black">
        <div className={a.text_ar ? '[[lang=ar]_&]:hidden' : ''}><NewsTicker label="News" text={a.text_en} /></div>
        {a.text_ar && <div className="hidden [[lang=ar]_&]:block"><NewsTicker label="تنبيه" text={a.text_ar} rtl /></div>}
      </aside>
    </HideOnAdmin>
  )
}
