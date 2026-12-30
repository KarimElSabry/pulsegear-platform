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
    expect(seen).toContain('https://api.groq.com/openai/v1/audio/transcriptions'); expect(seen).toContain('whisper-large-v3')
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

describe('Groq with an OpenAI model name left in Vercel', () => {
  it('uses the Groq model instead', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k'); vi.stubEnv('TRANSCRIBE_MODEL', 'gpt-4o-transcribe')
    let sent = ''
    const fetchImpl = vi.fn(async (u: unknown, init?: RequestInit) => {
      if (String(u).includes('groq')) { sent = String((init!.body as FormData).get('model')); return new Response(JSON.stringify({ text: 'hi' })) }
      return new Response(new Uint8Array([1]), { headers: { 'content-type': 'video/mp4' } })
    }) as unknown as typeof fetch
    await transcribeAudio('https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1', { fetchImpl })
    vi.unstubAllEnvs()
    expect(sent).toBe('whisper-large-v3')
  })
})

describe('OpenAI', () => {
  it('uses gpt-transcribe and sends the language as a list', async () => {
    vi.stubEnv('GROQ_API_KEY', ''); vi.stubEnv('OPENAI_API_KEY', 'k'); vi.stubEnv('TRANSCRIBE_MODEL', ''); vi.stubEnv('TRANSCRIBE_LANGUAGE', 'ar')
    let form = new FormData()
    const fetchImpl = (async (u: unknown, init?: RequestInit) => {
      if (String(u).includes('api.openai.com')) { form = init!.body as FormData; return Response.json({ text: 'hi' }) }
      return audioRes()
    }) as typeof fetch
    await transcribeAudio('https://x.fbsbx.com/a', { fetchImpl })
    vi.unstubAllEnvs()
    expect(form.get('model')).toBe('gpt-transcribe')
    expect(form.get('languages[]')).toBe('ar')
    expect(form.has('language')).toBe(false)
  })
})
