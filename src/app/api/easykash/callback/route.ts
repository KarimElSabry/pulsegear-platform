// src/app/api/easykash/callback/route.ts
// The address you paste into EasyKash > Integration Settings > Callback URL:  https://YOUR-SITE/api/easykash/callback
// EasyKash calls it after a successful payment. Nothing is trusted until the signature (made with EASYKASH_HMAC_SECRET) is checked.
// Their docs do not say whether they send POST or GET, so both are accepted; a plain visit with no data just answers "ok".

import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { easykashKeys } from '@/lib/easykash'
import { handleCallback } from '@/lib/online-payment-service'
import { sendTelegramMessage } from '@/lib/telegram'

export const dynamic = 'force-dynamic'

async function receive(raw: Record<string, unknown>) {
  const r = await handleCallback(createAdminSupabaseClient(), raw, { secret: easykashKeys().secret, notify: sendTelegramMessage })
  if (r.status !== 200) console.error('[easykash] callback refused:', r.result)
  if (r.result === 'paid') for (const p of ['/admin/orders', '/admin/checkouts', '/account/orders', '/track-order']) revalidatePath(p)
  return NextResponse.json({ result: r.result }, { status: r.status })
}

export async function POST(req: Request) {
  const type = req.headers.get('content-type') ?? ''
  try {
    if (type.includes('application/json')) return receive((await req.json()) as Record<string, unknown>)
    return receive(Object.fromEntries((await req.formData()).entries()))
  } catch { return NextResponse.json({ result: 'unreadable' }, { status: 400 }) }
}

export async function GET(req: Request) {
  const q = Object.fromEntries(new URL(req.url).searchParams.entries())
  if (!q.signatureHash) return NextResponse.json({ result: 'ok' }) // someone (or EasyKash's "test" button) just opened the address
  return receive(q)
}
