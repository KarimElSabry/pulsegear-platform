// src/app/api/cron/tax-reminder/route.ts
// On the 3rd of each month: a Telegram reminder to download last month's CIB and Revolut statements and upload them at /admin/tax.
// (Neither bank lets us pull statements automatically; uploading them is the one manual step. Matching then runs by itself.)

import { NextResponse, type NextRequest } from 'next/server'
import { withJobLog } from '@/lib/jobs'
import { isAdminToken, isCronAuthorized, ADMIN_COOKIE } from '@/lib/admin-auth'
import { sendTelegramMessage } from '@/lib/telegram'
import { SITE_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'

async function run(req: NextRequest) {
  if (!isCronAuthorized(req) && !isAdminToken(req.cookies.get(ADMIN_COOKIE)?.value)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 1)
  const month = d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' })
  await sendTelegramMessage(`🧾 <b>Tax reminder: ${month}</b>\n1) Download the ${month} statement from CIB (PDF) and from Revolut (CSV).\n2) Upload both at ${SITE_URL}/admin/tax\nMatching runs by itself after the upload.`)
  return NextResponse.json({ ok: true, month })
}

export const GET = withJobLog('tax-reminder', run)
