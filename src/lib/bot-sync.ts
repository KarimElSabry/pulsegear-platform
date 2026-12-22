// src/lib/bot-sync.ts
// Tells the Instagram agent's Make scenario that prices changed (optional). Set BOT_SYNC_WEBHOOK to a Make webhook URL.
// The agent already reads /api/bot-feed on every message, so this is only needed if you keep a stored copy of the prices in Make.
// Never throws: a failed ping must not break a price update.

export async function pingBotSync(reason: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const url = process.env.BOT_SYNC_WEBHOOK
  if (!url || !/^https:\/\//.test(url)) return false
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'prices_updated', reason, at: new Date().toISOString() }), signal: AbortSignal.timeout(8000) })
    return res.ok
  } catch { return false }
}
