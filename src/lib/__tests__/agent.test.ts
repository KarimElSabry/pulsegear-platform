import { describe, it, expect, vi } from 'vitest'
import { FakeDb } from './fakeDb'
import { runAgent, parseModelAnswer, type AgentDeps } from '@/lib/agent'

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
  it('reads JSON wrapped in text, rejects junk', () => {
    expect(parseModelAnswer('ok ' + good + ' bye')?.reply).toBe('أهلاً')
    expect(parseModelAnswer('no json')).toBeNull()
    expect(parseModelAnswer('{"reply":"x"}')).toBeNull()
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
  it('handover alerts the owner and locks the chat: the next message skips the model', async () => {
    const s = setup(async () => JSON.stringify({ reply: 'تمام', lead: 'HOT', handover: true, reason: 'price objection', product: '', budget: '', summary: 'غالي' }))
    expect((await runAgent(s.db, input, s.deps)).handover).toBe(true)
    expect(s.notify).toHaveBeenCalledTimes(1)
    const again = await runAgent(s.db, { ...input, text: 'hello?' }, s.deps)
    expect(s.callModel).toHaveBeenCalledTimes(1)
    expect(again.handover).toBe(true)
    expect(s.notify).toHaveBeenCalledTimes(2)
  })
  it('model failure: fallback, alert, and no lock', async () => {
    const s = setup(async () => null)
    const out = await runAgent(s.db, input, s.deps)
    expect(out.handover).toBe(true)
    expect(s.notify).toHaveBeenCalledTimes(1)
    expect(await rows(s.db, 'agent_memory')).toHaveLength(0)
  })
  it('daily limit stops model calls', async () => {
    const s = setup(async () => good, { dailyLimit: 2 })
    await runAgent(s.db, { ...input, id: 'a' }, s.deps)
    await runAgent(s.db, { ...input, id: 'b' }, s.deps)
    const out = await runAgent(s.db, { ...input, id: 'c' }, s.deps)
    expect(s.callModel).toHaveBeenCalledTimes(2)
    expect(out.handover).toBe(true)
  })
})
