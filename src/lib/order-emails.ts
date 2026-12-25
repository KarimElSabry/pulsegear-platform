// src/lib/order-emails.ts
// The email a customer gets when you post an update on their order (status change or comment), if you leave "Email the customer" ticked.
// Pure mail builder + one sender that NEVER throws: a failed email must not undo the update you just saved.

import type { SupabaseClient } from '@supabase/supabase-js'
import { mailText } from '@/lib/campaign-email'
import { layout, type Mail } from '@/lib/seller-emails'
import { sendTransactionalEmail } from '@/lib/brevo'
import { SITE_URL } from '@/lib/site'

export type OrderUpdate = { title: string; comment?: string | null; expected?: string | null }

export function orderUpdateMail(i: OrderUpdate & { customerName?: string | null; code?: string | null; siteUrl?: string }): Mail {
  const first = (i.customerName ?? '').trim().split(/\s+/)[0] || 'there'
  const code = (i.code ?? '').trim()
  const site = (i.siteUrl ?? SITE_URL).replace(/\/$/, '')
  const paragraphs = [
    `Hi ${mailText(first)}, here is an update on your order${code ? ` ${mailText(code)}` : ''}.`,
    `<strong>${mailText(i.title)}</strong>`,
    i.comment?.trim() ? mailText(i.comment) : '',
    i.expected ? `Expected delivery: ${mailText(i.expected)}` : '',
    'You can follow every step of your order any time on the Track Order page. If you have a question, just reply on Instagram or WhatsApp.',
  ].filter(Boolean)
  return {
    subject: `Your Pulse Gear order${code ? ` ${code}` : ''}: ${i.title}`.replace(/[<>\r\n]/g, ' ').slice(0, 150),
    html: layout('Order update', paragraphs, { label: 'Track your order', url: `${site}/track-order${code ? `?code=${encodeURIComponent(code)}` : ''}` }),
  }
}

type DealRow = { id: string; user_id: string | null; checkout_id: string | null; checkout_code: string | null; order_code: string | null; customer_name: string | null; expected_delivery_date: string | null }
export type NotifyDeps = { send?: typeof sendTransactionalEmail; accountEmail?: (userId: string) => Promise<string | null> }

/**
 * Emails ONE message per order (an order with several items still gets one email).
 * The address comes from the checkout form, or from the linked account when the order was made by hand.
 * Returns what happened, in words you can show in the admin message.
 */
export async function notifyOrderCustomers(db: SupabaseClient, dealIds: string[], update: OrderUpdate, deps: NotifyDeps = {}): Promise<string> {
  try {
    const send = deps.send ?? sendTransactionalEmail
    const accountEmail = deps.accountEmail ?? (async (id: string) => { const { data } = await db.auth.admin.getUserById(id); return data?.user?.email ?? null })
    const { data } = await db.from('deals').select('id, user_id, checkout_id, checkout_code, order_code, customer_name, expected_delivery_date').in('id', dealIds)
    const deals = (data as DealRow[] | null) ?? []
    if (!deals.length) return 'Customer not emailed (order not found).'
    const checkoutIds = [...new Set(deals.map((d) => d.checkout_id).filter((x): x is string => !!x))]
    const emailOf = new Map<string, string>()
    if (checkoutIds.length) {
      const { data: rows } = await db.from('checkout_orders').select('id, email').in('id', checkoutIds)
      for (const r of (rows as { id: string; email: string | null }[] | null) ?? []) if (r.email) emailOf.set(r.id, r.email)
    }
    const byOrder = new Map<string, DealRow>()
    for (const d of deals) byOrder.set(d.checkout_code ?? d.order_code ?? d.id, byOrder.get(d.checkout_code ?? d.order_code ?? d.id) ?? d)
    let sent = 0; let noEmail = 0
    for (const [code, d] of byOrder) {
      const to = (d.checkout_id ? emailOf.get(d.checkout_id) : null) ?? (d.user_id ? await accountEmail(d.user_id).catch(() => null) : null)
      if (!to) { noEmail++; continue }
      const mail = orderUpdateMail({ ...update, expected: update.expected ?? d.expected_delivery_date, customerName: d.customer_name, code: d.checkout_code ?? d.order_code ?? (code === d.id ? null : code) })
      if (await send({ to, subject: mail.subject, html: mail.html })) sent++
    }
    if (sent) return 'Customer emailed.'
    return noEmail ? 'Customer not emailed: no email address on this order.' : 'Customer not emailed: the email service refused it (check the Health page).'
  } catch {
    return 'Customer not emailed (something went wrong); the update itself is saved.'
  }
}
