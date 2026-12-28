// src/app/api/instagram-agent/route.ts
// ManyChat "External Request": POST {id, first_name, ig_username, text} with "Authorization: Bearer <AGENT_KEY>".
// Answers {reply, handover}. Needs ANTHROPIC_API_KEY and AGENT_KEY in Vercel (optional: AGENT_MODEL, AGENT_DAILY_LIMIT, GROQ_API_KEY or OPENAI_API_KEY for voice notes).

import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { safeEqual } from '@/lib/admin-auth'
import { runAgent } from '@/lib/agent'
import { SYSTEM_PROMPT, KNOWLEDGE } from '@/lib/agent-prompt.generated'
import { sendTelegramMessage } from '@/lib/telegram'
import { trackOrder } from '@/app/track-order/actions'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const system = `${SYSTEM_PROMPT}\n\n# KNOWLEDGE FILE\n${KNOWLEDGE}`

// ManyChat gives up after about 10 seconds, so the model gets 7.
async function callModel(sys: string, user: string): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) { console.error('[agent] ANTHROPIC_API_KEY is not set'); return null }
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.AGENT_MODEL || 'claude-haiku-5-5', max_tokens: 700, system: [{ type: 'text', text: sys, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: user }] }),
      signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) { console.error('[agent] model refused:', res.status, (await res.text()).slice(0, 200)); return null }
    const data = (await res.json()) as { content?: { type: string; text?: string }[] }
    return data.content?.find((c) => c.type === 'text')?.text ?? null
  } catch (err) { console.error('[agent] model call failed:', err instanceof Error ? err.message : err); return null }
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
      { callModel, track, notify: sendTelegramMessage, system, dailyLimit: Number(process.env.AGENT_DAILY_LIMIT) || 400 })
    return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[agent] failed:', err instanceof Error ? err.message : err)
    return NextResponse.json({ reply: 'الفريق هيرد عليك هنا في أقرب وقت 🙏', handover: true }, { status: 200 })
  }
}
