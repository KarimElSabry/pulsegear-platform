import { describe, expect, it } from 'vitest'
import { FakeDb } from './fakeDb'
import { MAX_ANNOUNCEMENT, readAnnouncement, saveAnnouncement, SUGGESTED } from '@/lib/announcement'

describe('announcement', () => {
  it('saves and reads one line, and refuses empty or too long text', async () => {
    const db = new FakeDb() as never
    expect((await saveAnnouncement(db, { text_en: ' ', text_ar: '', active: true })).ok).toBe(false)
    expect((await saveAnnouncement(db, { text_en: 'x'.repeat(MAX_ANNOUNCEMENT + 1), text_ar: '', active: false })).ok).toBe(false)
    expect((await saveAnnouncement(db, { ...SUGGESTED, active: true })).ok).toBe(true)
    expect(await readAnnouncement(db)).toMatchObject({ text_en: SUGGESTED.text_en, active: true })
  })
})
