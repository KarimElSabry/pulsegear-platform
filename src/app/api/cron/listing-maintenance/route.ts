// src/app/api/cron/listing-maintenance/route.ts
// Weekly job (Mondays): asks sellers "is it still available?" after 60 days, takes listings down 14 days after an unanswered reminder, and deletes
// drafts nobody finished in 30 days (with their private photos). Also callable by a logged-in admin.

import { NextResponse, type NextRequest } from 'next/server'
import { revalidatePath } from 'next/cache'
import { withJobLog } from '@/lib/jobs'
import { isAdminToken, isCronAuthorized, ADMIN_COOKIE } from '@/lib/admin-auth'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { liveDeps } from '@/lib/seller-listing-deps'
import { runMaintenance } from '@/lib/seller-listing-service'

export const dynamic = 'force-dynamic'

async function run(req: NextRequest) {
  if (!isCronAuthorized(req) && !isAdminToken(req.cookies.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const summary = await runMaintenance(createAdminSupabaseClient(), liveDeps())
    if (summary.expired > 0) for (const p of ['/', '/products', '/admin/listings']) revalidatePath(p)
    return NextResponse.json({ ok: true, ...summary })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'failed'
    // before the marketplace SQL is run there is nothing to maintain: not an error worth an alert
    if (/seller_listings|PGRST205|42P01/.test(message)) return NextResponse.json({ ok: true, skipped: 'Run the seller marketplace migration first.' })
    return NextResponse.json({ ok: false, error: message }, { status: 502 })
  }
}

export const GET = withJobLog('listing-maintenance', run)
