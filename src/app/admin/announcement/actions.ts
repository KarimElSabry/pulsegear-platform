'use server'

import { revalidatePath } from 'next/cache'
import { assertAdmin } from '@/lib/admin-auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { saveAnnouncement } from '@/lib/announcement'

export async function saveAnnouncementAction(_prev: { ok: boolean; message: string } | null, form: FormData) {
  await assertAdmin()
  const r = await saveAnnouncement(createAdminSupabaseClient(), { text_en: String(form.get('text_en') ?? ''), text_ar: String(form.get('text_ar') ?? ''), active: form.get('active') === 'on' })
  if (r.ok) revalidatePath('/', 'layout')
  return r
}
