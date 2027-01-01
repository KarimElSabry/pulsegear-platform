import { describe, it, expect, vi } from 'vitest'
import { FakeDb } from './fakeDb'
import { runAgent, parseModelAnswer, modelRequest, type AgentDeps } from '@/lib/agent'

vi.mock('@/lib/bot-context', () => ({ buildBotContext: async () => ({ note: '', productUrl: 'u', campaigns: [], catalog: 'cat', matches: [], tracking: null }) }))
vi.mock('@/lib/transcribe', () => ({ transcribeAudio: async () => ({ ok: true, text: 'garmin swim' }) }))

const good = JSON.stringify({ reply: 'أهلاً', lead: 'WARM', handover: false, reason: '', product: 'x', budget: '', summary: 's' })
const input = { id: 'c1', firstName: 'Sara', igUsername: 'sara', text: 'hi' }
function setup(model: AgentDeps['callModel'], over: Partial<AgentDeps> = {}) {
  const db = new FakeDb() as never
  const notify = vi.fn(async () => undefined)
  const callModel = vi.fn(model)
  return { db, notify, callModel, deps: { callModel, notify, track: async () => ({}) as never, system: 'sys', dailyLimit: 5, ...over } as AgentDeps }
}
const rows = async (db: unknown, t: string) => ((await (db as FakeDb).from(t).select('*')) as { data: unknown[] }).data

describe('parseModelAnswer', () => {
  it('removes links to other websites, keeps ours', () => {
    const reply = 'No, it cannot. https://forums.garmin.com/x/1\nSee (https://manuals.plus/a) https://pulsegear-platform.vercel.app/products/15'
    expect(parseModelAnswer(JSON.stringify({ reply }))?.reply).toBe('No, it cannot.\nSee  https://pulsegear-platform.vercel.app/products/15')
  })
  it('reads an answer with a real line break inside a text value', () => {
    expect(parseModelAnswer('{\n "reply": "one\ntwo \\"q\\"", "summary": "سطر\nسطر" }')?.reply).toBe('one\ntwo "q"')
  })
  it('reads JSON wrapped in text, rejects junk', () => {
    expect(parseModelAnswer('ok ' + good + ' bye')?.reply).toBe('أهلاً')
    expect(parseModelAnswer('no json')).toBeNull()
    expect(parseModelAnswer('{"reply":"x"}')?.handover).toBe(false) // a missing handover is not a handover
    expect(parseModelAnswer('{"reply":"x","handover":"TRUE"}')?.handover).toBe(true)
    expect(parseModelAnswer('{"handover":true}')).toBeNull()
    expect(parseModelAnswer(null)).toBeNull()
  })
})

describe('runAgent', () => {
  it('replies, saves memory and a lead, no alert', async () => {
    const s = setup(async () => good)
    const out = await runAgent(s.db, input, s.deps)
    expect(out).toMatchObject({ reply: 'أهلاً', handover: false })
    expect((await rows(s.db, 'agent_memory'))[0]).toMatchObject({ chat_key: 'c1', handed_over_until: null })
    expect(await rows(s.db, 'agent_leads')).toHaveLength(1)
    expect(s.notify).not.toHaveBeenCalled()
  })
  it('saves why a voice note could not be turned into text', async () => {
    const { db, deps } = setup(async () => good, { transcribe: async () => ({ ok: false, reason: 'transcription service refused (404)' }) })
    await runAgent(db as never, { ...input, text: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1' }, deps)
    expect(await rows(db, 'agent_leads')).toEqual([expect.objectContaining({ voice_ok: false, reason: 'voice: transcription service refused (404)' })])
  })

  it('handover alerts the owner and locks the chat: the next message skips the model', async () => {
    const s = setup(async () => JSON.stringify({ reply: 'تمام', lead: 'HOT', handover: true, reason: 'price objection', product: '', budget: '', summary: 'غالي' }))
    expect((await runAgent(s.db, input, s.deps)).handover).toBe(true)
    expect(s.notify).toHaveBeenCalledTimes(1)
    expect(String(s.notify.mock.calls[0])).toContain('price objection')
    const again = await runAgent(s.db, { ...input, text: 'hello?' }, s.deps)
    expect(s.callModel).toHaveBeenCalledTimes(1)
    expect(again.handover).toBe(true)
    expect(s.notify).toHaveBeenCalledTimes(2)
  })
  it('after the grace minutes a new message means the owner removed the tag: the agent answers again and is told the chat was given back', async () => {
    let t = new Date('2026-12-29T10:00:00Z')
    const seen: string[] = []
    let answer = JSON.stringify({ reply: 'تمام', lead: 'HOT', handover: 'true', reason: 'payment', product: '', budget: '', summary: 's' }) // "true" as text also counts
    const s = setup(async (_sys, user) => { seen.push(user); return answer }, { now: () => t })
    expect((await runAgent(s.db, input, s.deps)).handover).toBe(true)
    expect(seen[0]).toContain('Customer name: Sara')
    t = new Date('2026-12-29T10:06:00Z'); answer = good
    const out = await runAgent(s.db, { ...input, text: 'thanks' }, s.deps)
    expect(out.handover).toBe(false)
    expect(seen[1]).toContain('given this chat back'); expect(seen[1]).toContain('(do not use a name)')
  })
  it('never gives the model a name with emojis or symbols', async () => {
    const seen: string[] = []
    const s = setup(async (_sys, user) => { seen.push(user); return good })
    await runAgent(s.db, { ...input, firstName: 'Mo🌪️' }, s.deps)
    expect(seen[0]).toContain('(do not use a name)')
  })
  it('model failure: tells the customer the team will reply, hands the chat over and alerts the owner', async () => {
    const s = setup(async () => null)
    const out = await runAgent(s.db, input, s.deps)
    expect(out).toMatchObject({ handover: true, reply: 'The team will reply here shortly 🙏' })
    expect(s.notify).toHaveBeenCalledTimes(1)
  })
  it('gives the model the ad the customer clicked, and remembers it', async () => {
    const seen: string[] = []
    const s = setup(async (_sys, user) => { seen.push(user); return good })
    await runAgent(s.db, { ...input, text: '', ad: 'FR 970 offer' }, s.deps)
    await runAgent(s.db, { ...input, text: 'details?' }, s.deps)
    expect(seen[0]).toContain('Ad they clicked: FR 970 offer')
    expect(seen[0]).toContain('they tapped our ad')
    expect(seen[1]).toContain('[They came from our ad: FR 970 offer]')
  })
  it('daily limit stops model calls', async () => {
    const s = setup(async () => good, { dailyLimit: 2 })
    await runAgent(s.db, { ...input, id: 'a' }, s.deps)
    await runAgent(s.db, { ...input, id: 'b' }, s.deps)
    const out = await runAgent(s.db, { ...input, id: 'c' }, s.deps)
    expect(s.callModel).toHaveBeenCalledTimes(2)
    expect(out.handover).toBe(false)
  })
})

describe('the Claude request and repeated failures', () => {
  it('keeps thinking short on Claude 5 models and sends neither setting to older ones', () => {
    expect(modelRequest('claude-haiku-5-5', 's', 'u')).toMatchObject({ output_config: { effort: 'low' }, thinking: { type: 'disabled' } })
    expect(modelRequest('claude-sonnet-5-6', 's', 'u')).not.toHaveProperty('thinking')
    expect(modelRequest('claude-haiku-4-5', 's', 'u')).not.toHaveProperty('output_config')
  })
  it('tells the owner why, and hands the chat over on the first failure', async () => {
    const s = setup(async () => { throw new Error('Claude refused: 400 credit balance is too low') })
    expect((await runAgent(s.db, input, s.deps)).handover).toBe(true)
    expect(String(s.notify.mock.calls[0])).toContain('credit balance')
    await runAgent(s.db, { ...input, text: 'anyone?' }, s.deps)
    expect(s.callModel).toHaveBeenCalledTimes(1) // silent after the handover: no more model calls
  })
})
