// Cases taken from real customer chats (names removed).
import { describe, expect, it, vi } from 'vitest'
import { FakeDb } from './fakeDb'
import { collectAnswer, modelRequest, replyLanguage, runAgent, withOrderFromHistory, type AgentDeps } from '@/lib/agent'
import { buildBotContext } from '@/lib/bot-context'

vi.mock('@/lib/promotions-service', () => ({ loadLiveSaleItems: async () => [] }))

const answer = (reply: string) => JSON.stringify({ reply, lead: 'WARM', handover: false, reason: '', product: '', budget: '', summary: '' })
const input = { id: 'c1', firstName: 'Zed', igUsername: 'z', text: '' }
function shop() {
  const db = new FakeDb()
  db.seed('products', [
    { id: 94, title: 'Garmin Forerunner 165', brand: 'Garmin', status: 'available', price_egp: 17600, description: 'AMOLED, 11 days' },
    { id: 91, title: 'Garmin Forerunner 265', brand: 'Garmin', status: 'available', price_egp: 24000, description: 'AMOLED, 13 days' },
    { id: 223, title: 'Garmin Forerunner 965', brand: 'Garmin', status: 'available', price_egp: 32250, client_listing: true },
    { id: 224, title: 'Garmin Secret', brand: 'Garmin', status: 'available', price_egp: 1, client_listing: true, hidden: true },
  ])
  return db
}
const deps = (callModel: AgentDeps['callModel'], over: Partial<AgentDeps> = {}): AgentDeps => ({ callModel, notify: async () => undefined, track: async () => ({ ok: false }) as never, system: 's', dailyLimit: 50, ...over })

describe('real chats', () => {
  it('a seller finds their listing: public client listings are given apart from the catalog, hidden ones never', async () => {
    const ctx = await buildBotContext(shop() as never, "im selling my garmin through you but can't find it", async () => ({}) as never)
    expect(ctx.clientListings).toContain('#223 Garmin Forerunner 965 | available | ')
    expect(ctx.clientListings).toContain('/products/223')
    expect(ctx.clientListings).not.toContain('Secret')
    expect(ctx.catalog).not.toContain('965')
  })
  it('"compare the 165 and the 265" finds both products', async () => {
    const ctx = await buildBotContext(shop() as never, 'تعرف تعملي مقارنة بين ال ١٦٥ و ال ٢٦٥ظ', async () => ({}) as never)
    expect(ctx.matches.products.map((p) => p.id).sort()).toEqual([91, 94])
  })
  it('order ID first, the 4 digits in the next message', async () => {
    const history = 'Customer: order ID PG-3D5A3FEA Agent: محتاج كمان آخر 4 أرقام من التليفون'
    expect(withOrderFromHistory('6544', history)).toBe('PG-3D5A3FEA 6544')
    expect(withOrderFromHistory('ميزانيتي 5000', 'Customer: PG-3D5A3FEA Agent: بتدور على إيه؟')).toBe('ميزانيتي 5000')
    const track = vi.fn(async () => ({ ok: true }) as never)
    await buildBotContext(shop() as never, withOrderFromHistory('٦٥٤٤', history), track)
    expect(track).toHaveBeenCalledWith('PG-3D5A3FEA', '6544')
  })
  it('English is answered in English, one short word follows the chat', () => {
    expect(replyLanguage("What's your physical location")).toMatch(/^English/)
    expect(replyLanguage('ايه الاخبار')).toBe('Egyptian Arabic')
    expect(replyLanguage('Tri')).toMatch(/earlier in History/)
  })
  it('a photo is described to the model as a photo, not as an empty message', async () => {
    const seen: string[] = []
    await runAgent(shop() as never, { ...input, text: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1' }, deps(async (_s, u) => { seen.push(u); return answer('x') }, { transcribe: async () => ({ ok: false, reason: 'not an audio file (image/jpeg)' }) }))
    expect(seen[0]).toContain('Customer message: (a photo')
  })
})

describe('web research in two requests', () => {
  const haiku = (reply = 'مش متأكد من الفرق', research = 'Garmin Forerunner 165 vs Garmin Forerunner 265: main differences', handover = false) => async () => JSON.stringify({ reply, research, handover, lead: 'WARM' })
  const setup = (text: string | Error = JSON.stringify({ reply: 'الـ 265 فيها GPS متعدد الترددات', handover: false }), dailyLimit = 5) => {
    const work: (() => Promise<void>)[] = []
    const ask = vi.fn(async (_s: string, _u: string) => { if (text instanceof Error) throw text; return { text, usage: '1 searches' } })
    return { work, ask, research: { ask, defer: (w: () => Promise<void>) => { work.push(w) }, dailyLimit } }
  }
  const msg = { ...input, text: 'قارن بين ١٦٥ و ٢٦٥' }
  const fast = { waitMs: 0 }

  it('says one moment, then gives the researched answer once, and remembers it', async () => {
    const db = shop(), r = setup()
    const first = await runAgent(db as never, msg, deps(haiku(), { research: r.research }))
    expect(first).toMatchObject({ research: true, handover: false }); expect(first.reply).toContain('ثواني')
    await r.work[0]()
    expect(r.ask.mock.calls[0][1]).toContain('Garmin Forerunner 265: AMOLED, 13 days') // our own pages go along
    const second = await collectAnswer(db as never, input, async () => undefined, fast)
    expect(second?.reply).toContain('متعدد الترددات')
    expect(String(db.tables.agent_memory[0].history)).toContain('متعدد الترددات'); expect(String(db.tables.agent_memory[0].history)).not.toContain('ثواني')
    expect(db.tables.agent_leads[0]).toMatchObject({ reason: 'web research', reply: second?.reply })
    expect(await collectAnswer(db as never, input, async () => undefined, fast)).toBeNull()
  })
  it('late or failed research: the customer gets the normal answer and the log says why', async () => {
    const late = shop()
    await runAgent(late as never, msg, deps(haiku(), { research: setup().research }))
    expect((await collectAnswer(late as never, input, async () => undefined, fast))?.reply).toBe('مش متأكد من الفرق')
    expect(late.tables.agent_leads[0].reason).toBe('research was too slow')
    const db = shop(), r = setup(new Error('400 web search is not enabled'))
    await runAgent(db as never, msg, deps(haiku(), { research: r.research })); await r.work[0]()
    expect((await collectAnswer(db as never, input, async () => undefined, fast))?.reply).toBe('مش متأكد من الفرق')
    expect(db.tables.agent_leads[0].reason).toContain('not enabled')
  })
  it('spends nothing when: the same question was answered before, the daily limit is reached, no research is asked, a handover, or ManyChat cannot collect', async () => {
    const db = shop(), r = setup(undefined, 1)
    await runAgent(db as never, msg, deps(haiku(), { research: r.research })); await r.work[0]()
    const again = await runAgent(db as never, { ...msg, id: 'c2' }, deps(haiku('مش متأكد', 'garmin forerunner 265 vs Garmin Forerunner 165: main differences'), { research: r.research }))
    expect(again).toMatchObject({ research: false }); expect(again.reply).toContain('متعدد الترددات')
    const capped = await runAgent(db as never, { ...msg, id: 'c3' }, deps(haiku('مش متأكد', 'Garmin Fenix 8: weight'), { research: r.research }))
    expect(capped).toMatchObject({ research: false, reply: 'مش متأكد' })
    for (const d of [deps(haiku('أهلاً', ''), { research: setup().research }), deps(haiku('x', 'q', true), { research: setup().research }), deps(haiku('أهلاً'))]) expect((await runAgent(shop() as never, msg, d)).research).toBe(false)
    expect(r.ask).toHaveBeenCalledTimes(1)
  })
  it('without the new table the customer still gets the normal answer', async () => {
    const db = shop(); db.failing.add('agent_research')
    expect(await runAgent(db as never, msg, deps(haiku(), { research: setup().research }))).toMatchObject({ research: false, reply: 'مش متأكد من الفرق' })
  })
  it('a compatibility it could not confirm goes to the owner', async () => {
    const db = shop(), r = setup(JSON.stringify({ reply: 'مش مؤكد، والفريق هيأكدلك هنا', handover: true })), notify = vi.fn(async () => undefined)
    await runAgent(db as never, msg, deps(haiku(), { research: r.research })); await r.work[0]()
    expect((await collectAnswer(db as never, input, notify, fast))?.handover).toBe(true)
    expect(notify).toHaveBeenCalledTimes(1)
  })
  it('only the research request carries the search tool, two searches at most', () => {
    expect(modelRequest('claude-haiku-5-5', 's', 'u')).not.toHaveProperty('tools')
    expect(modelRequest('claude-sonnet-5-6', 's', 'u', true).tools?.[0]).toMatchObject({ name: 'web_search', max_uses: 2 })
  })
})
