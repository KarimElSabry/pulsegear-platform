import { afterEach, describe, expect, it, vi } from 'vitest'
import { pingBotSync } from '../bot-sync'

afterEach(() => { delete process.env.BOT_SYNC_WEBHOOK })

describe('pingBotSync', () => {
  it('does nothing without a webhook, or with a non-https one', async () => {
    const f = vi.fn()
    expect(await pingBotSync('x', f as unknown as typeof fetch)).toBe(false)
    process.env.BOT_SYNC_WEBHOOK = 'http://insecure.example'
    expect(await pingBotSync('x', f as unknown as typeof fetch)).toBe(false)
    expect(f).not.toHaveBeenCalled()
  })
  it('posts the event, and never throws when the call fails', async () => {
    process.env.BOT_SYNC_WEBHOOK = 'https://hook.make.com/abc'
    const ok = vi.fn(async () => ({ ok: true }))
    expect(await pingBotSync('reprice', ok as unknown as typeof fetch)).toBe(true)
    expect(JSON.parse((ok.mock.calls[0] as unknown as [string, { body: string }])[1].body)).toMatchObject({ event: 'prices_updated', reason: 'reprice' })
    expect(await pingBotSync('x', (async () => { throw new Error('down') }) as unknown as typeof fetch)).toBe(false)
  })
})
