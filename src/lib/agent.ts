// src/lib/agent.ts
// The Instagram sales agent, inside the website. ManyChat sends one customer message; this returns the reply and whether a human must take over.
// Steps: (voice -> text) -> chat memory -> catalog/search/tracking -> Claude -> save lead and memory -> Telegram alert on handover.
// Everything outside (model, Telegram, transcription, order tracking) is passed in, so it can be tested.

import type { SupabaseClient } from '@supabase/supabase-js'
import { buildBotContext } from '@/lib/bot-context'
import { resolveCustomerText } from '@/lib/customer-text'
import type { TrackResult } from '@/app/track-order/actions'

export type AgentInput = { id: string; firstName: string; igUsername: string; text: string }
export type AgentOutput = { reply: string; handover: boolean; customerText: string }
export type AgentDeps = {
  /** one call to the model; returns its raw text, or null when it failed */
  callModel: (system: string, user: string) => Promise<string | null>
  track: (order: string, last4: string) => Promise<TrackResult>
  notify: (html: string) => Promise<unknown>
  system: string
  dailyLimit: number
  now?: () => Date
  transcribe?: Parameters<typeof resolveCustomerText>[2]
}

type Parsed = { reply: string; lead: string; handover: boolean; reason: string; product: string; budget: string; summary: string }
const HOLD_HOURS = 24
const MEMORY_CHARS = 1500
const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
const cut = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const arabic = (t: string) => /[\u0600-\u06FF]/.test(t)

/** The model must answer with one JSON object; anything else counts as a failure. */
export function parseModelAnswer(raw: string | null): Parsed | null {
  if (!raw) return null
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try {
    const j = JSON.parse(raw.slice(a, b + 1)) as Record<string, unknown>
    const reply = cut(j.reply, 900)
    if (!reply || typeof j.handover !== 'boolean') return null
    return { reply, handover: j.handover, lead: ['HOT', 'WARM', 'COLD'].includes(String(j.lead)) ? String(j.lead) : 'COLD', reason: cut(j.reason, 60), product: cut(j.product, 200), budget: cut(j.budget, 100), summary: cut(j.summary, 400) }
  } catch { return null }
}

export async function runAgent(db: SupabaseClient, input: AgentInput, deps: AgentDeps): Promise<AgentOutput> {
  const now = deps.now ? deps.now() : new Date()
  const { plain, shown, voice } = await resolveCustomerText(input.text, '', deps.transcribe)
  const who = `${esc(input.firstName)} · instagram.com/${esc(input.igUsername)}`
  const log = (p: Partial<Parsed> & { handover: boolean; reply: string }) =>
    db.from('agent_leads').insert({ chat_key: input.id, name: input.firstName, instagram: input.igUsername, lead: p.lead ?? null, product: p.product ?? null, budget: p.budget ?? null, summary: p.summary ?? null, handover: p.handover, reason: p.reason ?? null, message: shown, reply: p.reply, voice_ok: voice.used ? voice.ok : null })

  const { data: mem } = await db.from('agent_memory').select('history, handed_over_until').eq('chat_key', input.id).maybeSingle()
  const memory = mem as { history: string; handed_over_until: string | null } | null

  // With the team already: no model call, one short reassurance, and the owner is pinged again.
  if (memory?.handed_over_until && new Date(memory.handed_over_until) > now) {
    const reply = arabic(shown) || !shown ? 'الفريق هيرد عليك هنا في أقرب وقت 🙏' : 'The team will reply here shortly 🙏'
    await log({ handover: true, reply, reason: 'still with team' })
    await deps.notify(`💬 <b>Customer wrote again (waiting for you)</b>\n${who}\n"${esc(shown.slice(0, 200))}"`)
    return { reply, handover: true, customerText: shown }
  }

  // Spending guard: at most dailyLimit messages a day reach the model (protects the Anthropic bill).
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
  const { data: today } = await db.from('agent_leads').select('id').gte('created_at', dayStart).limit(deps.dailyLimit + 1)
  if (((today as unknown[]) ?? []).length >= deps.dailyLimit) {
    const reply = 'الفريق هيرد عليك هنا في أقرب وقت 🙏'
    await log({ handover: true, reply, reason: 'daily limit' })
    await deps.notify(`⚠️ <b>Agent daily limit reached</b>\n${who}\nRaise AGENT_DAILY_LIMIT in Vercel if this is expected.`)
    return { reply, handover: true, customerText: shown }
  }

  const ctx = await buildBotContext(db, plain, deps.track)
  const { data: ans } = await db.from('agent_answers').select('question, answer').eq('active', true).limit(60)
  const approved = ((ans as { question: string; answer: string }[]) ?? []).map((a) => `Q: ${a.question}\nA: ${a.answer}`).join('\n')
  const user = [
    `Customer name: <${input.firstName}>`, `History: ${memory?.history ?? ''}`, `Catalog:\n${ctx.catalog}`, `ProductUrl: ${ctx.productUrl}`, `MarketplaceUrl: ${ctx.marketplaceUrl}`, `SellUrl: ${ctx.sellUrl}`,
    `Campaigns: ${JSON.stringify(ctx.campaigns)}`, `Matches: ${JSON.stringify(ctx.matches)}`, `Tracking: ${JSON.stringify(ctx.tracking)}`,
    `Approved answers:\n${approved}`, `Customer message: ${shown}`,
  ].join('\n')

  const parsed = parseModelAnswer(await deps.callModel(deps.system, user))
  if (!parsed) { // the model failed or answered badly: the customer is told the team will reply, and the owner is pinged (no 24 hour lock: it may be a one-off)
    const reply = arabic(shown) || !shown ? 'حصلت مشكلة بسيطة عندنا، الفريق هيرد عليك هنا في أقرب وقت 🙏' : 'Small hiccup on our side, the team will reply here shortly 🙏'
    await log({ handover: true, reply, reason: 'agent error' })
    await deps.notify(`⚠️ <b>Agent could not answer</b>\n${who}\n"${esc(shown.slice(0, 200))}"`)
    return { reply, handover: true, customerText: shown }
  }

  const history = `${memory?.history ?? ''} Customer: ${shown} Agent: ${parsed.reply}`.trim().slice(-MEMORY_CHARS)
  await db.from('agent_memory').upsert({ chat_key: input.id, history, handed_over_until: parsed.handover ? new Date(now.getTime() + HOLD_HOURS * 3_600_000).toISOString() : null, updated_at: now.toISOString() }, { onConflict: 'chat_key' })
  await log(parsed)
  if (parsed.handover) await deps.notify(`🔔 <b>Human needed</b>\n${who}\n${esc(parsed.reason)} | ${esc(parsed.summary)}`)
  return { reply: parsed.reply, handover: parsed.handover, customerText: shown }
}
