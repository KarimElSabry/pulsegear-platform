// src/lib/transcribe.ts
// Turns an Instagram voice note into text for the sales agent (speech-to-text). Uses Groq (GROQ_API_KEY, whisper-large-v3) when that key is set, otherwise OpenAI (OPENAI_API_KEY, gpt-transcribe). Never throws: the agent must still answer when it fails.
// Safety: only https links on known Meta / ManyChat / Amazon hosts are downloaded (plus AUDIO_HOSTS from the environment), at most 8 MB, 6 seconds.

export type Transcript = { ok: true; text: string } | { ok: false; reason: string }

const HOST_SUFFIXES = ['fbsbx.com', 'fbcdn.net', 'cdninstagram.com', 'manychat.com', 'amazonaws.com']
const MAX_BYTES = 8 * 1024 * 1024

export function allowedAudioUrl(raw: string, extraHosts = process.env.AUDIO_HOSTS ?? ''): URL | null {
  try {
    const u = new URL(raw.trim())
    if (u.protocol !== 'https:' || u.username || u.password) return null
    const host = u.hostname.toLowerCase()
    const list = [...HOST_SUFFIXES, ...extraHosts.split(',').map((s) => s.trim().toLowerCase().replace(/^\./, '')).filter(Boolean)]
    return list.some((s) => host === s || host.endsWith(`.${s}`)) ? u : null
  } catch { return null }
}

/** timeoutMs: one limit for download + transcription together (the Instagram agent must answer within ManyChat's 10 seconds) */
type Deps = { fetchImpl?: typeof fetch; apiKey?: string; model?: string; timeoutMs?: number }

async function download(url: URL, f: typeof fetch, signal?: AbortSignal): Promise<{ bytes: ArrayBuffer; type: string } | string> {
  let current = url
  for (let hop = 0; hop < 2; hop++) {
    const res = await f(current, { redirect: 'manual', signal: signal ?? AbortSignal.timeout(6000) })
    if (res.status >= 300 && res.status < 400) {
      const next = allowedAudioUrl(new URL(res.headers.get('location') ?? '', current).toString())
      if (!next) return 'redirect to a host that is not allowed'
      current = next
      continue
    }
    if (!res.ok) return `download failed (${res.status})`
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!/^(audio\/|video\/mp4|application\/octet-stream)/.test(type)) return `not an audio file (${type || 'unknown type'})`
    const length = Number(res.headers.get('content-length') ?? 0)
    if (length > MAX_BYTES) return 'file too large'
    const bytes = await res.arrayBuffer()
    if (bytes.byteLength > MAX_BYTES) return 'file too large'
    return { bytes, type }
  }
  return 'too many redirects'
}

export async function transcribeAudio(rawUrl: string, deps: Deps = {}): Promise<Transcript> {
  try {
    const useGroq = deps.apiKey === undefined && !!process.env.GROQ_API_KEY
    const apiKey = deps.apiKey ?? (useGroq ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY)
    if (!apiKey) return { ok: false, reason: 'voice notes are not set up (no GROQ_API_KEY or OPENAI_API_KEY)' }
    const url = allowedAudioUrl(rawUrl)
    if (!url) return { ok: false, reason: 'link is not on an allowed host' }
    const f = deps.fetchImpl ?? fetch
    const total = deps.timeoutMs ? AbortSignal.timeout(deps.timeoutMs) : undefined
    const file = await download(url, f, total)
    if (typeof file === 'string') return { ok: false, reason: file }
    const form = new FormData()
    // Instagram sends audio as .mp4 (type video/mp4). Groq and OpenAI accept mp4 audio when it is named .mp4 and typed audio/mp4.
    const isMp4 = file.type.includes('mp4') || file.type === 'application/octet-stream'
    form.set('file', new Blob([file.bytes], { type: isMp4 ? 'audio/mp4' : file.type }), isMp4 ? 'voice.mp4' : `voice.${file.type.includes('ogg') ? 'ogg' : file.type.includes('wav') ? 'wav' : file.type.includes('webm') ? 'webm' : 'mp3'}`)
    // an OpenAI model name (gpt-...) left in TRANSCRIBE_MODEL while Groq is used would be refused: use Groq's own model instead
    const wanted = deps.model ?? (process.env.TRANSCRIBE_MODEL?.trim() || undefined)
    const model = useGroq ? (wanted && !wanted.startsWith('gpt-') ? wanted : 'whisper-large-v3') : wanted ?? 'gpt-transcribe'
    form.set('model', model)
    // TRANSCRIBE_LANGUAGE=ar tells the model to expect Arabic (much better for Egyptian speech); leave it empty to auto-detect.
    const language = (process.env.TRANSCRIBE_LANGUAGE ?? '').trim()
    if (/^[a-z]{2}$/.test(language)) form.set(model === 'gpt-transcribe' ? 'languages[]' : 'language', language) // OpenAI's gpt-transcribe takes a list
    form.set('prompt', 'عايز ساعة جري، حزام نبض، ميزانيتي، كام سعرها، متاح، توصيل. Pulse Gear, Garmin, Polar, Coros, Wahoo, WHOOP, Forerunner, Fenix')
    const res = await f(useGroq ? 'https://api.groq.com/openai/v1/audio/transcriptions' : 'https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: total ?? AbortSignal.timeout(15000) })
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').replace(/(gsk_|sk-)[A-Za-z0-9_-]+/g, '***').slice(0, 160)
      return { ok: false, reason: `transcription service refused (${res.status}) ${detail}`.trim() }
    }
    const data = (await res.json()) as { text?: string }
    const text = (data.text ?? '').trim().slice(0, 1000)
    return text ? { ok: true, text } : { ok: false, reason: 'nothing was heard' }
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message.slice(0, 80) : 'failed' }
  }
}
