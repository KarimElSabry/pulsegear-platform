//src/app/api/bot-serach/route.ts

import { NextResponse } from 'next/server'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { safeEqual } from '@/lib/admin-auth'
import { botSearch } from '@/lib/bot-search'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const secret = process.env.BOT_FEED_KEY
  const url = new URL(req.url)
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? url.searchParams.get('key')
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json(await botSearch(createAdminSupabaseClient(), url.searchParams.get('q') ?? ''), { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Search unavailable' }, { status: 502 })
  }
}