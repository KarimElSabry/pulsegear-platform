// src/app/api/instagram-agent/route.ts
// ManyChat "External Request": POST {id, first_name, ig_username, text} with "Authorization: Bearer <AGENT_KEY>".
// Answers {reply, handover (1 = the owner is needed, 0 = not)}. Needs ANTHROPIC_API_KEY and AGENT_KEY in Vercel (optional: AGENT_MODEL, AGENT_DAILY_LIMIT, GROQ_API_KEY or OPENAI_API_KEY for voice notes).

import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { safeEqual } from '@/lib/admin-auth'
import { modelRequest, runAgent } from '@/lib/agent'
import { SYSTEM_PROMPT, KNOWLEDGE } from '@/lib/agent-prompt.generated'
import { sendTelegramMessage } from '@/lib/telegram'
import { trackOrder } from '@/app/track-order/actions'
import { SITE_URL } from '@/lib/site'
import { transcribeAudio } from '@/lib/transcribe'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

// the prompt files are written with the first address of the site; the live address (NEXT_PUBLIC_SITE_URL) replaces it, so a new domain needs no edit
// one switch for the whole site: NEXT_PUBLIC_EASYKASH=on once online payment really works
const ONLINE_PAYMENT = process.env.NEXT_PUBLIC_EASYKASH === 'on'
  ? 'ONLINE PAYMENT: LIVE. After the team confirms an order, the customer can pay the FULL amount online on their order page (the link they got after "Confirm order") through the payment gateway EasyKash: bank cards, mobile wallets, Fawry or Aman cash, instalment plans. Online payment is only for products sold by Pulse Gear itself, never for Marketplace items listed by clients. The other way stays as it is: 50% deposit by InstaPay or bank transfer and 50% cash on delivery. You cannot take a payment or send a payment link yourself.'
  : 'ONLINE PAYMENT: NOT LIVE YET. Paying by card, wallet or instalments through the payment gateway EasyKash is being set up, with no date. Today the only way is a 50% deposit by InstaPay or bank transfer and 50% cash on delivery.'
const system = `${SYSTEM_PROMPT}\n\n# KNOWLEDGE FILE\n${KNOWLEDGE}\n${ONLINE_PAYMENT}`.replaceAll('https://pulsegear-platform.vercel.app', SITE_URL).replaceAll('pulsegear-platform.vercel.app', SITE_URL.replace(/^https?:\/\//, ''))

// ManyChat gives up after about 10 seconds. The model gets what is left of the budget after a voice note was transcribed.
// A failure is thrown with its reason, so it reaches the owner's Telegram.
async function callModel(sys: string, user: string, msLeft: number): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY?.trim()
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set in Vercel')
  const model = process.env.AGENT_MODEL?.trim() || 'claude-haiku-5-5'
  const ms = Math.max(2500, Math.min(7500, msLeft))
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(modelRequest(model, sys, user)),
    signal: AbortSignal.timeout(ms),
  }).catch((e) => { throw new Error(`${model} did not answer within ${Math.round(ms / 1000)}s (${e instanceof Error ? e.name : e})`) })
  if (!res.ok) throw new Error(`Claude refused ${model}: ${res.status} ${(await res.text()).slice(0, 220)}`)
  const data = (await res.json()) as { content?: { type: string; text?: string }[]; stop_reason?: string }
  const text = data.content?.find((c) => c.type === 'text')?.text
  if (!text) throw new Error(`${model} sent no text (stop reason: ${data.stop_reason})`)
  return text
}

export async function POST(req: Request) {
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!process.env.AGENT_KEY || !safeEqual(given ?? null, process.env.AGENT_KEY)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }) }
  const id = String(b.id ?? '')
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  const track = async (order: string, last4: string) => { const f = new FormData(); f.set('order_code', order); f.set('phone_last4', last4); return trackOrder(null, f) }
  try {
    const out = await runAgent(createAdminSupabaseClient(), { id, firstName: String(b.first_name ?? '').slice(0, 60), igUsername: String(b.ig_username ?? '').slice(0, 60), text: String(b.text ?? '').slice(0, 1500) },
      { callModel, track, notify: sendTelegramMessage, system, dailyLimit: Number(process.env.AGENT_DAILY_LIMIT) || 400, transcribe: (url) => transcribeAudio(url, { timeoutMs: 5000 }) })
    // 1 / 0, not true / false: the ManyChat condition is "handover is 1"
    return NextResponse.json({ ...out, handover: out.handover ? 1 : 0 }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[agent] failed:', err instanceof Error ? err.message : err)
    return NextResponse.json({ reply: 'الفريق هيرد عليك هنا في أقرب وقت 🙏', handover: 1 }, { status: 200 })
  }
}
