import { describe, expect, it, vi } from 'vitest'
import { allowedAudioUrl, transcribeAudio } from '../transcribe'

const audioRes = (type = 'audio/mp4') => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': type } })

describe('allowedAudioUrl', () => {
  it('accepts Meta/ManyChat https hosts only', () => {
    expect(allowedAudioUrl('https://lookaside.fbsbx.com/a.mp4')).not.toBeNull()
    expect(allowedAudioUrl('http://lookaside.fbsbx.com/a.mp4')).toBeNull()
    expect(allowedAudioUrl('https://evilfbsbx.com/a')).toBeNull()
    expect(allowedAudioUrl('https://fbsbx.com.evil.io/a')).toBeNull()
    expect(allowedAudioUrl('https://169.254.169.254/x')).toBeNull()
    expect(allowedAudioUrl('https://u:p@x.fbsbx.com/a')).toBeNull()
    expect(allowedAudioUrl('https://cdn.mine.com/a', 'mine.com')).not.toBeNull()
  })
})

describe('transcribeAudio', () => {
  it('downloads then transcribes', async () => {
    const f = vi.fn(async (u: unknown) => (String(u).includes('openai') ? Response.json({ text: ' عايز ساعة جارمن ' }) : audioRes())) as unknown as typeof fetch
    expect(await transcribeAudio('https://x.fbsbx.com/a', { fetchImpl: f, apiKey: 'k' })).toEqual({ ok: true, text: 'عايز ساعة جارمن' })
  })
  it('uses Groq when GROQ_API_KEY is set', async () => {
    process.env.GROQ_API_KEY = 'gsk_x'
    const seen: string[] = []
    const f = (async (u: unknown, init?: RequestInit) => { seen.push(String(u)); return String(u).includes('groq') ? (seen.push(String((init?.body as FormData).get('model'))), Response.json({ text: 'hi' })) : audioRes() }) as typeof fetch
    try { expect((await transcribeAudio('https://x.fbsbx.com/a', { fetchImpl: f })).ok).toBe(true) } finally { delete process.env.GROQ_API_KEY }
    expect(seen).toContain('https://api.groq.com/openai/v1/audio/transcriptions'); expect(seen).toContain('whisper-large-v3-turbo')
  })
  it('fails politely without a key, on a bad host, a non-audio file, or a service error', async () => {
    const no = vi.fn() as unknown as typeof fetch
    expect((await transcribeAudio('https://x.fbsbx.com/a', { fetchImpl: no, apiKey: '' })).ok).toBe(false)
    expect((await transcribeAudio('https://evil.com/a', { fetchImpl: no, apiKey: 'k' })).ok).toBe(false)
    expect(no).not.toHaveBeenCalled()
    expect((await transcribeAudio('https://x.fbsbx.com/a', { fetchImpl: (async () => audioRes('text/html')) as typeof fetch, apiKey: 'k' })).ok).toBe(false)
    const err = (async (u: unknown) => (String(u).includes('openai') ? new Response('', { status: 500 }) : audioRes())) as typeof fetch
    expect((await transcribeAudio('https://x.fbsbx.com/a', { fetchImpl: err, apiKey: 'k' })).ok).toBe(false)
  })
  it('refuses a redirect to a host that is not allowed', async () => {
    const f = (async () => new Response(null, { status: 302, headers: { location: 'https://evil.com/x' } })) as typeof fetch
    expect((await transcribeAudio('https://x.fbsbx.com/a', { fetchImpl: f, apiKey: 'k' })).ok).toBe(false)
  })
})
