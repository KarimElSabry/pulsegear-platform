// src/app/api/bot-track/route.ts
// Order status for the Instagram sales agent. Same proof as the public Track Order page (order ID + last 4 digits of the phone),
// plus the BOT_FEED_KEY secret. Returns only what the customer would see on that page.

import { NextResponse } from 'next/server'
import { safeEqual } from '@/lib/admin-auth'
import { trackOrder } from '@/app/track-order/actions'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const secret = process.env.BOT_FEED_KEY
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: { order?: unknown; last4?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }) }
  const f = new FormData()
  f.set('order_code', String(body.order ?? '').slice(0, 40))
  f.set('phone_last4', String(body.last4 ?? '').slice(0, 10))
  const r = await trackOrder(null, f)
  if (!r.ok) return NextResponse.json({ found: false, message: r.message ?? 'Not found' })
  return NextResponse.json({ found: true, order: r.order ?? null, orders: r.orders ?? null, pendingCheckout: r.checkout ?? null })
}
