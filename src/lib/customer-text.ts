// src/lib/customer-text.ts
// ManyChat puts the link of a voice note or photo in the normal `text` field. This turns it into words (voice) or an empty message (photo or failure).
// Used by /api/bot-context (Make) and /api/instagram-agent (the agent inside the website).

import { transcribeAudio, type Transcript } from '@/lib/transcribe'

export const isMediaLink = (t: string) => /^https:\/\/lookaside\.fbsbx\.com\/ig_messaging_cdn\/\S+$/.test(t.trim())

export async function resolveCustomerText(text: string, audio = '', transcribe: (url: string) => Promise<Transcript> = transcribeAudio) {
  const link = audio.trim() || (isMediaLink(text) ? text.trim() : '')
  const heard = link ? await transcribe(link) : null
  const plain = heard?.ok ? heard.text : isMediaLink(text) ? '' : text // a media link that could not be read never reaches the model
  const shown = heard?.ok ? `[voice note, may contain mistakes] ${plain}` : plain
  const voice = heard ? (heard.ok ? { used: true, ok: true } : { used: true, ok: false, problem: heard.reason }) : { used: false, ok: true }
  return { plain, shown, voice }
}
