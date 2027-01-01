import { describe, expect, it, vi } from 'vitest'
import { FakeDb } from './fakeDb'
import { modelRequest, runAgent, type AgentDeps } from '@/lib/agent'
import { fetchCustomerImage } from '@/lib/customer-image'

vi.mock('@/lib/bot-context', () => ({ buildBotContext: async () => ({ campaigns: [], catalog: 'cat', matches: [], tracking: null }) }))

const link = 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1&signature=x'
const image = { mediaType: 'image/jpeg', data: 'AAA' }

describe('pictures', () => {
  it('shows the picture to the model', async () => {
    const callModel = vi.fn<AgentDeps['callModel']>(async () => JSON.stringify({ reply: 'دي 570', handover: false }))
    const deps: AgentDeps = { callModel, fetchImage: async () => image, transcribe: async () => ({ ok: false, reason: 'not an audio file (image/jpeg)' }), track: async () => ({ ok: false }) as never, notify: async () => true, system: 's', dailyLimit: 9 }
    const out = await runAgent(new FakeDb() as never, { id: 'c', firstName: 'A', igUsername: 'a', text: link }, deps)
    expect(out.reply).toBe('دي 570')
    expect(callModel.mock.calls[0][1]).toContain('they sent the attached picture')
    expect(callModel.mock.calls[0][1]).not.toContain('lookaside')
    expect(callModel.mock.calls[0][3]).toEqual(image)
    expect(modelRequest('claude-haiku-5-5', 's', 'u', false, image).messages[0].content[0]).toMatchObject({ type: 'image' })
  })
  it('downloads only images, only from Meta hosts, also after a redirect', async () => {
    const ok = vi.fn(async () => new Response('abc', { headers: { 'content-type': 'image/jpeg' } }))
    expect((await fetchCustomerImage(link, ok as never))?.mediaType).toBe('image/jpeg')
    expect(await fetchCustomerImage('https://evil.example/a.jpg', ok as never)).toBeNull()
    expect(ok).toHaveBeenCalledTimes(1)
    const away = async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/a.jpg' } })
    expect(await fetchCustomerImage(link, away as never)).toBeNull()
    const video = async () => new Response('abc', { headers: { 'content-type': 'video/mp4' } })
    expect(await fetchCustomerImage(link, video as never)).toBeNull()
  })
})
