// src/lib/agent.ts
// The Instagram sales agent, inside the website. ManyChat sends one customer message; this returns the reply and whether a human must take over.
// Steps: (voice -> text) -> chat memory -> catalog/search/tracking -> Claude -> save lead and memory -> Telegram alert on handover.
// Everything outside (model, Telegram, transcription, order tracking) is passed in, so it can be tested.

import type { SupabaseClient } from '@supabase/supabase-js'
import { buildBotContext } from '@/lib/bot-context'
import { isMediaLink, resolveCustomerText } from '@/lib/customer-text'
import type { CustomerImage } from '@/lib/customer-image'
import { collectResearch, holdingLine, startResearch, type ResearchDeps } from '@/lib/agent-research'
import type { TrackResult } from '@/app/track-order/actions'
import { SITE_URL } from '@/lib/site'

/** ad: what the advert they clicked says, typed by the owner into that ad's ManyChat flow */
export type AgentInput = { id: string; firstName: string; igUsername: string; text: string; ad?: string }
export type AgentOutput = { reply: string; handover: boolean; customerText: string; research?: boolean }
export type AgentDeps = {
  /** one call to the model; returns its raw text, or null when it failed */
  callModel: (system: string, user: string, msLeft: number, image?: CustomerImage) => Promise<string | null>
  /** downloads a photo the customer sent; absent = the agent says it cannot open pictures */
  fetchImage?: (url: string) => Promise<CustomerImage | null>
  /** web research for spec questions; absent = the ManyChat flow cannot collect a later answer, so the normal answer is sent */
  research?: ResearchDeps
  track: (order: string, last4: string) => Promise<TrackResult>
  notify: (html: string) => Promise<unknown>
  system: string
  dailyLimit: number
  /** ManyChat gives up after about 10 seconds: everything (voice note + model) must fit in this many milliseconds */
  budgetMs?: number
  now?: () => Date
  transcribe?: Parameters<typeof resolveCustomerText>[2]
}

type Parsed = { reply: string; lead: string; handover: boolean; reason: string; product: string; budget: string; summary: string; research: string }
// After a handover ManyChat adds the tag "human" and stops calling this site, so the agent is silent until the owner removes the tag.
// ManyChat only calls this site when the tag is absent. A message that still arrives within this short window means the tag was NOT added (ManyChat flow problem): the agent keeps quiet and warns the owner.
// A message after that means the owner removed the tag: the chat is released and the agent answers again.
// shortcut: the site cannot see the tag itself; if you remove it within 30 seconds of the handover, the customer gets one more "the team will reply" line.
const TAG_GRACE_MINUTES = 0.5 // long enough for messages sent in a burst before ManyChat has added the tag
const RELEASED = '[The team took over after the last handover and has now given this chat back. That request is handled: continue normally.]'
/** The name is given to the model only when it is safe to use: plain letters, 2 to 20 of them (no emojis, symbols or usernames). */
export const usableName = (n: string) => (/^\p{L}{2,20}$/u.test(n.trim()) ? n.trim() : '')
// about 10 turns: enough that the agent does not ask again for the sport or budget the customer already gave
const MEMORY_CHARS = 4000
const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
const cut = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const arabic = (t: string) => /[\u0600-\u06FF]/.test(t)

/**
 * The request for Claude. The Claude 5 models think before they answer unless told otherwise, which is too slow for a chat that
 * must answer in seconds and can use up the whole answer: Haiku 5.5 gets thinking off, the others the lightest effort.
 * Older models (4.x) reject these settings, so they get none.
 */
export function modelRequest(model: string, system: string, user: string, search = false, image?: CustomerImage) {
  return {
    model, max_tokens: 2000,
    ...(/claude-(haiku|sonnet|opus)-5|claude-fable/.test(model) ? { output_config: { effort: 'low' } } : {}),
    ...(/claude-haiku-5/.test(model) ? { thinking: { type: 'disabled' } } : {}),
    ...(search ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }] } : {}), // the basic version: the newer ones run extra code first, too slow here
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: image ? [{ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } }, { type: 'text', text: user }] : user }],
  }
}

/** Tells the model which language to answer in: left to itself it drifts to Arabic, because its instructions are full of Arabic. */
export function replyLanguage(text: string): string {
  const t = text.replace(/^\[voice note[^\]]*\]/, '').replace(/https?:\/\/\S+/g, '')
  if (arabic(t)) return 'Egyptian Arabic'
  if ((t.match(/[a-z]{2,}/gi) ?? []).length >= 3) return 'English (Egyptian Arabic only if the message is Arabic written in English letters)'
  return 'the language the customer used earlier in History; if this is the first message, the language of this message'
}

/** The order ID and the 4 digits often come in two messages. When we just asked for the 4 digits, put the order ID from the history back next to them. */
export function withOrderFromHistory(text: string, history: string): string {
  const order = history.match(/PG-[0-9A-F]{8}/gi)?.at(-1)
  const asked = /[4٤]/.test(history.split('Agent:').at(-1) ?? '')
  return order && asked && !/PG-/i.test(text) && /^\D{0,20}[\d٠-٩]{4}\D{0,20}$/.test(text) ? `${order} ${text}` : text
}

/** Customers only get links to our own site: a web lookup once sent them to forums and manual sites. */
export const ownLinksOnly = (text: string) => text
  .replace(/\(?\bhttps?:\/\/[^\s)]+\)?/g, (m) => {
    const url = m.replace(/^\(|\)$/g, '')
    try { return new URL(url).host === new URL(SITE_URL).host ? m : '' } catch { return '' }
  })
  .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()

/** The model must answer with one JSON object; anything else counts as a failure. */
export function parseModelAnswer(raw: string | null): Parsed | null {
  if (!raw) return null
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try {
    // models sometimes press Enter inside a text value (the two-line summary), which JSON does not allow: escape it
    const json = raw.slice(a, b + 1).replace(/"(?:[^"\\]|\\[\s\S])*"/g, (v) => v.replace(/\r?\n/g, '\\n').replace(/[\t\r]/g, ' '))
    const j = JSON.parse(json) as Record<string, unknown>
    const reply = ownLinksOnly(cut(j.reply, 900))
    if (!reply) return null
    // models differ: true, "true" and 1 all mean a handover; anything else does not
    const handover = j.handover === true || j.handover === 1 || String(j.handover).toLowerCase() === 'true'
    return { reply, handover, lead: ['HOT', 'WARM', 'COLD'].includes(String(j.lead)) ? String(j.lead) : 'COLD', reason: cut(j.reason, 60), product: cut(j.product, 200), budget: cut(j.budget, 100), summary: cut(j.summary, 400), research: cut(j.research, 200) }
  } catch { return null }
}

export async function runAgent(db: SupabaseClient, input: AgentInput, deps: AgentDeps): Promise<AgentOutput> {
  const started = Date.now()
  const now = deps.now ? deps.now() : new Date()
  const resolved = await resolveCustomerText(input.text, '', deps.transcribe)
  const { plain, shown } = resolved
  // the voice step saw a picture, not a sound: let the model look at it
  const image = deps.fetchImage && isMediaLink(input.text) && !shown ? await deps.fetchImage(input.text.trim()) : null
  const voice = image ? { used: false, ok: true } : resolved.voice
  // a photo or an unheard voice note arrives without words: say which one it was, so the answer is about that and not a repeat of the last one
  const ad = cut(input.ad, 600)
  const said = shown || (image ? '(they sent the attached picture)' : ad ? '(they tapped our ad and wrote nothing yet)' : voice.used && !voice.ok && !String(voice.problem).startsWith('not an audio file') ? '(a voice note that could not be heard)' : '(a photo, sticker or file you cannot open)')
  let webNote: string | null = image ? 'looked at a picture' : null
  const who = `${esc(input.firstName)} · instagram.com/${esc(input.igUsername)}`
  const log = (p: Partial<Parsed> & { handover: boolean; reply: string }) =>
    db.from('agent_leads').insert({ chat_key: input.id, name: input.firstName, instagram: input.igUsername, lead: p.lead ?? null, product: p.product ?? null, budget: p.budget ?? null, summary: p.summary ?? null, handover: p.handover, reason: p.reason || (voice.ok ? webNote : `voice: ${voice.problem}`), message: shown || (image ? '[picture]' : ''), reply: p.reply, voice_ok: voice.used ? voice.ok : null })

  const { data: mem } = await db.from('agent_memory').select('history, handed_over_until').eq('chat_key', input.id).maybeSingle()
  const memory = mem as { history: string; handed_over_until: string | null } | null

  // Handed over a moment ago and a message still reached us: ManyChat did not add the "human" tag. No model call; handover again so ManyChat retries the tag.
  if (memory?.handed_over_until && new Date(memory.handed_over_until) > now) {
    const reply = arabic(shown) || !shown ? 'الفريق هيرد عليك هنا في أقرب وقت 🙏' : 'The team will reply here shortly 🙏'
    await log({ handover: true, reply, reason: 'still with team' })
    await deps.notify(`⚠️ <b>The "human" tag was not added in ManyChat</b>\n${who} wrote again right after a handover.\nCheck the flow: condition "handover is 1" → Add Tag human.\n"${esc(shown.slice(0, 200))}"`)
    return { reply, handover: true, customerText: shown }
  }
  // Handed over earlier and a message reaches us now: the owner removed the tag, so the chat is released.
  const past = memory?.handed_over_until ? `${memory.history} ${RELEASED}` : memory?.history ?? ''

  // Spending guard: at most dailyLimit messages a day reach the model (protects the Anthropic bill).
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
  const { data: today } = await db.from('agent_leads').select('id').gte('created_at', dayStart).limit(deps.dailyLimit + 1)
  if (((today as unknown[]) ?? []).length >= deps.dailyLimit) {
    const reply = 'الفريق هيرد عليك هنا في أقرب وقت 🙏'
    await log({ handover: false, reply, reason: 'daily limit' })
    await deps.notify(`⚠️ <b>Agent daily limit reached</b>\n${who}\nRaise AGENT_DAILY_LIMIT in Vercel if this is expected.`)
    return { reply, handover: false, customerText: shown } // not a handover: ManyChat would tag the chat "human" and silence the agent for good
  }

  const ctx = await buildBotContext(db, `${withOrderFromHistory(plain, past)} ${ad}`.trim(), deps.track) // the ad text also finds the product pages it names
  const { data: ans } = await db.from('agent_answers').select('question, answer').eq('active', true).limit(60)
  const approved = ((ans as { question: string; answer: string }[]) ?? []).map((a) => `Q: ${a.question}\nA: ${a.answer}`).join('\n')
  const user = [
    `Customer name: ${past ? '(do not use a name)' : usableName(input.firstName) || '(do not use a name)'}`, `History: ${past}`, ...(ad ? [`Ad they clicked: ${ad}`] : []), `Catalog:\n${ctx.catalog}`, `ProductUrl: ${ctx.productUrl}`, `MarketplaceUrl: ${ctx.marketplaceUrl}`, `SellUrl: ${ctx.sellUrl}`, `MyWatchesUrl: ${ctx.myWatchesUrl}`, `ClientListings:\n${ctx.clientListings}`,
    `Campaigns: ${JSON.stringify(ctx.campaigns)}`, `Matches: ${JSON.stringify(ctx.matches)}`, `Tracking: ${JSON.stringify(ctx.tracking)}`,
    `Approved answers:\n${approved}`, `Customer message: ${said}`, `Reply in: ${image && !plain && !past ? 'Egyptian Arabic' : replyLanguage(plain)}`,
  ].join('\n')

  let why = ''
  let parsed: Parsed | null = null
  try {
    const left = (deps.budgetMs ?? 8500) - (Date.now() - started)
    const raw = await deps.callModel(deps.system, user, left, image ?? undefined)
    parsed = parseModelAnswer(raw)
    if (!parsed) why = raw ? `the answer was not in the expected format (${raw.length} characters). Its end: ${raw.slice(-200)}` : 'no answer'
  } catch (err) { why = err instanceof Error ? err.message : String(err) }

  if (!parsed) {
    // Any failure goes straight to the owner: the customer is never asked to send the message again.
    const reply = arabic(shown) || !shown ? 'الفريق هيرد عليك هنا في أقرب وقت 🙏' : 'The team will reply here shortly 🙏'
    await db.from('agent_memory').upsert({ chat_key: input.id, history: `${past} Customer: ${shown}`.trim().slice(-MEMORY_CHARS), handed_over_until: new Date(now.getTime() + TAG_GRACE_MINUTES * 60_000).toISOString(), updated_at: now.toISOString() }, { onConflict: 'chat_key' })
    await log({ handover: true, reply, reason: 'agent error' })
    await deps.notify(`⚠️ <b>Agent could not answer, the chat is now yours</b>\n${who}\n"${esc(shown.slice(0, 200))}"\nWhy: ${esc(why.slice(0, 300))}`)
    return { reply, handover: true, customerText: shown }
  }

  // Our pages do not have the answer: a stronger model looks it up while the customer reads "one moment"; ManyChat then asks for the result (collectAnswer).
  const looked = deps.research && parsed.research && !parsed.handover ? await startResearch(db, { chatKey: input.id, question: parsed.research, fallback: parsed.reply }, deps.research, parseModelAnswer, now) : null
  if (looked) { parsed.reply = looked.reply; webNote = looked.note }

  const seenAd = ad && !past.includes(ad) ? ` [They came from our ad: ${ad}]` : '' // follow-up messages go through the normal flow, without the ad
  const history = `${past}${seenAd} Customer: ${said} Agent: ${parsed.reply}`.trim().slice(-MEMORY_CHARS)
  await db.from('agent_memory').upsert({ chat_key: input.id, history, handed_over_until: parsed.handover ? new Date(now.getTime() + TAG_GRACE_MINUTES * 60_000).toISOString() : null, updated_at: now.toISOString() }, { onConflict: 'chat_key' })
  await log(parsed)
  if (parsed.handover) await deps.notify([
    `🔔 <b>Human needed: ${esc(parsed.reason || 'handover')}</b> (${esc(parsed.lead)})`, who,
    parsed.product && `Product: ${esc(parsed.product)}`, parsed.budget && `Budget: ${esc(parsed.budget)}`,
    esc(parsed.summary), `Customer wrote: "${esc(shown.slice(0, 300))}"`, `We answered: "${esc(parsed.reply.slice(0, 300))}"`,
  ].filter(Boolean).join('\n'))
  return { reply: parsed.reply, handover: parsed.handover, customerText: shown, research: looked?.wait === true }
}

/** ManyChat's second request after "one moment": the researched answer, also put in the chat memory and the log in place of that line. */
export async function collectAnswer(db: SupabaseClient, input: { id: string; firstName: string; igUsername: string }, notify: AgentDeps['notify'], opts?: Parameters<typeof collectResearch>[2]): Promise<AgentOutput | null> {
  const found = await collectResearch(db, input.id, opts)
  if (!found) return null
  const hold = holdingLine(found.reply)
  const { data: mem } = await db.from('agent_memory').select('history').eq('chat_key', input.id).maybeSingle()
  const history = (mem as { history: string } | null)?.history ?? ''
  const at = history.lastIndexOf(hold)
  if (at >= 0) await db.from('agent_memory').update({ history: (history.slice(0, at) + found.reply + history.slice(at + hold.length)).slice(-MEMORY_CHARS), handed_over_until: found.handover ? new Date(Date.now() + TAG_GRACE_MINUTES * 60_000).toISOString() : null }).eq('chat_key', input.id)
  await db.from('agent_leads').update({ reply: found.reply, reason: found.handover ? 'unknown question' : found.note, handover: found.handover }).eq('chat_key', input.id).eq('reply', hold)
  if (found.handover) await notify(`🔔 <b>Human needed: a spec we could not confirm</b>\n${esc(input.firstName)} · instagram.com/${esc(input.igUsername)}\nWe answered: "${esc(found.reply.slice(0, 400))}"`)
  return { reply: found.reply, handover: found.handover, customerText: '' }
}
