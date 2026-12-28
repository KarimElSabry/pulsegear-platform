// src/app/api/bot-context/route.ts
// One call for the Instagram agent: POST {"text":"customer message"} with "Authorization: Bearer <BOT_FEED_KEY>".

import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { safeEqual } from '@/lib/admin-auth'
import { buildBotContext } from '@/lib/bot-context'
import { trackOrder } from '@/app/track-order/actions'
import { resolveCustomerText } from '@/lib/customer-text'

export const dynamic = 'force-dynamic'
export const maxDuration = 30 // a voice note is downloaded and transcribed first

// The key is accepted as "Authorization: Bearer <key>" or, for GET only, as ?key=<key> (easier to set in Make and to test in a browser).
const authorized = (req: Request, allowQuery = false) => {
  const secret = process.env.BOT_FEED_KEY
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() || (allowQuery ? new URL(req.url).searchParams.get('key')?.trim() ?? null : null)
  return !!secret && safeEqual(given, secret)
}

// GET ?text=... lets Make pass the customer text as a normal query field (Make URL-encodes it, so quotes and line breaks cannot break anything).
export async function GET(req: Request) {
  if (!authorized(req, true)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const q = new URL(req.url).searchParams
  return answer(q.get('text') ?? '', q.get('audio') ?? '')
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: { text?: unknown; audio?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }) }
  return answer(String(body.text ?? ''), String(body.audio ?? ''))
}

/** `audio` is the link of a voice note (optional). Use `customerText` from the answer as the customer's message. */
async function answer(text: string, audio = '') {
  const track = async (order: string, last4: string) => {
    const f = new FormData(); f.set('order_code', order); f.set('phone_last4', last4)
    return trackOrder(null, f)
  }
  try {
    const { plain, shown, voice } = await resolveCustomerText(text, audio)
    const ctx = await buildBotContext(createAdminSupabaseClient(), plain, track)
    return NextResponse.json({ ...ctx, customerText: shown, voice }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Context unavailable' }, { status: 502 })
  }
}
