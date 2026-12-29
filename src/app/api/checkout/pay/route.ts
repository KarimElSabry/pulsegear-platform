// src/app/api/checkout/pay/route.ts
// Public: the customer presses "Pay online" on their order page. Needs the order code and its secret token. Answers with the EasyKash page link.

import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { rateLimit } from '@/lib/rate-limit'
import { findByCodeAndToken } from '@/lib/checkout-service'
import { normalizeOrderCode } from '@/lib/orders'
import { easykashReady } from '@/lib/easykash'
import { startPayment } from '@/lib/online-payment-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown'
  if (!rateLimit(`pay:${ip}`, 8, 10 * 60_000)) return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })
  if (!easykashReady()) return NextResponse.json({ error: 'Online payment is not available yet.' }, { status: 503 })
  let body: { code?: unknown; token?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }) }
  const code = normalizeOrderCode(String(body.code ?? ''))
  const token = String(body.token ?? '')
  const db = createAdminSupabaseClient()
  const order = code && token ? await findByCodeAndToken(db, code, token) : null
  if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  const r = await startPayment(db, order)
  return r.ok ? NextResponse.json({ url: r.url }) : NextResponse.json({ error: r.message }, { status: 409 })
}
