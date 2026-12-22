// src/app/api/bot-feed/route.ts
// JSON with the live catalog, prices and campaigns for the Instagram sales agent (called by Make).
// Needs the secret in BOT_FEED_KEY: send it as "Authorization: Bearer <key>" or "?key=<key>". Without the variable set the route stays closed.

import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { safeEqual } from '@/lib/admin-auth'
import { buildBotFeed } from '@/lib/bot-feed'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const secret = process.env.BOT_FEED_KEY
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? new URL(req.url).searchParams.get('key')
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json(await buildBotFeed(createAdminSupabaseClient()), { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Feed unavailable' }, { status: 502 })
  }
}
