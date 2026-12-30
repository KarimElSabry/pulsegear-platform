// The announcement line above the site menu. Server only. Without the table it is simply not shown.
import type { SupabaseClient } from '@supabase/supabase-js'

export type Announcement = { text_en: string; text_ar: string; active: boolean }
export const MAX_ANNOUNCEMENT = 200
export const SUGGESTED: Announcement = {
  text_en: "Heads up: we're taking a short break to get organised. New order confirmations may take longer than usual. Thank you for your patience.",
  text_ar: 'تنبيه: إحنا واخدين بريك قصير نرتّب فيه أمورنا، فتأكيد الطلبات ممكن يتأخر شوية عن المعتاد. شكراً لصبركم.',
  active: false,
}

export async function readAnnouncement(db: SupabaseClient): Promise<Announcement | null> {
  const { data } = await db.from('announcement').select('text_en, text_ar, active').eq('id', 1).maybeSingle()
  return data as Announcement | null
}

export async function saveAnnouncement(db: SupabaseClient, a: Announcement): Promise<{ ok: boolean; message: string }> {
  const text_en = a.text_en.trim(), text_ar = a.text_ar.trim()
  if (text_en.length > MAX_ANNOUNCEMENT || text_ar.length > MAX_ANNOUNCEMENT) return { ok: false, message: `Keep each text under ${MAX_ANNOUNCEMENT} characters.` }
  if (a.active && !text_en) return { ok: false, message: 'Write the English text before showing it.' }
  const { error } = await db.from('announcement').upsert({ id: 1, text_en, text_ar, active: a.active, updated_at: new Date().toISOString() }, { onConflict: 'id' })
  if (error) return { ok: false, message: `Not saved: ${error.message}. Did you run 20261230_01_announcement.sql?` }
  return { ok: true, message: a.active ? 'Saved. The line is now on the site.' : 'Saved. The line is hidden.' }
}
