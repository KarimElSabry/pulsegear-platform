import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendAgentAlert } from '@/lib/telegram'
import { SYSTEM_PROMPT } from '@/lib/agent-prompt.generated'

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('agent alerts', () => {
  it('uses the agent bot, and the usual one when that fails', async () => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'main'); vi.stubEnv('TELEGRAM_CHAT_ID', '1'); vi.stubEnv('AGENT_TELEGRAM_BOT_TOKEN', 'agent')
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(u); return new Response('', { status: u.includes('botagent') ? 403 : 200 }) }))
    expect(await sendAgentAlert('x')).toBe(true)
    expect(urls.map((u) => u.split('/')[3])).toEqual(['botagent', 'botmain'])
  })
  // asking the model to write out its thinking gets ordinary questions refused (stop reason: refusal)
  it('the prompt asks for no reasoning in the answer', () => {
    expect(SYSTEM_PROMPT).not.toMatch(/"(think|thinking|reasoning)"|`think`|private notes/i)
  })
})
