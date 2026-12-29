// src/app/checkout/[code]/page.tsx
// Confirmation after "Confirm order". Opened with the order's secret token in the address (?t=...), which the browser also
// keeps, so only the customer who placed the order can see it.

import type { Metadata } from 'next'
import Link from 'next/link'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { findByCodeAndToken, releaseExpired } from '@/lib/checkout-service'
import { CHECKOUT_STATUS_LABEL, egp } from '@/lib/checkout-core'
import { normalizeOrderCode } from '@/lib/orders'
import TokenFinder from '@/components/cart/TokenFinder'
import CancelMyOrder from '@/components/cart/CancelMyOrder'
import PaymentOptions from '@/components/cart/PaymentOptions'
import { customerReceiptStatus } from '@/lib/receipt-service'
import { depositFor } from '@/lib/payment-details'
import PayOnline from '@/components/cart/PayOnline'
import { easykashReady } from '@/lib/easykash'
import { hasClientItem, paidOnline, settleByInquiry } from '@/lib/online-payment-service'
import { sendTelegramMessage } from '@/lib/telegram'

export const metadata: Metadata = { title: 'Your order | Pulse Gear Egypt', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function CheckoutOrderPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ t?: string; pay?: string }> }) {
  const { code: rawCode } = await params
  const { t, pay } = await searchParams
  const code = normalizeOrderCode(rawCode)
  if (!code) return <Shell><Missing /></Shell>
  if (!t) return <Shell><TokenFinder code={code} /></Shell>

  const db = createAdminSupabaseClient()
  await releaseExpired(db)
  const order = await findByCodeAndToken(db, code, t)
  if (!order) return <Shell><Missing /></Shell>

  const { data: items } = await db.from('checkout_items')
    .select('title, color_name, quantity, unit_price_egp, discount_egp, note').eq('checkout_id', order.id).order('id')

  const receipts = await customerReceiptStatus(db, order.id)
  const paid = receipts.some((r) => r.status === 'verified')
  const waiting = receipts.some((r) => r.status === 'submitted')
  const lastRejected = !paid && !waiting ? receipts.filter((r) => r.status === 'rejected').at(-1) : undefined
  const deposit = depositFor(order.total_egp)
  // Online payment (EasyKash): offered once you approved the order. Coming back from the payment page, we ask EasyKash ourselves in case their confirmation is late.
  const online = easykashReady()
  if (online && pay === 'back' && order.status === 'approved') await settleByInquiry(db, order.id, { notify: sendTelegramMessage }).catch(() => null)
  const paidFull = online ? await paidOnline(db, order.id) : false
  const ownItems = online && order.status === 'approved' ? !(await hasClientItem(db, order.id)) : true // client listings are never paid online

  return (
    <Shell>
      <p className="font-mono text-sm text-zinc-500">{order.code}</p>
      <h1 className="mt-1 text-3xl font-black text-white">{CHECKOUT_STATUS_LABEL[order.status]}</h1>

      {order.status === 'pending' && (
        <Box tone="green">
          <b>Thank you, {order.customer_name.split(' ')[0]}! We received your order.</b> We are holding your items for you. Choose how to pay the deposit below.
          Nothing has been charged yet.
        </Box>
      )}
      {order.status === 'approved' && (
        <Box tone="green">
          <b>Your order is confirmed.</b> Follow every step on{' '}
          <Link href={`/track-order?code=${order.code}`} className="font-bold underline">Track Order</Link> with this order ID and the last 4 digits of your phone.
        </Box>
      )}
      {(order.status === 'rejected' || order.status === 'cancelled') && (
        <Box tone="red">
          {order.status === 'rejected' ? `We could not confirm this order${order.review_note ? `: ${order.review_note}` : '.'}` : (order.review_note || 'This order was cancelled.')}{' '}
          The items were released. <Link href={`/contact?order=${order.code}`} className="font-bold underline">Contact us</Link> if you think this is a mistake.
        </Box>
      )}
      {order.status === 'expired' && (
        <Box tone="amber">
          The 24-hour hold ended and the items were released. If you still want them, <Link href={`/contact?order=${order.code}`} className="font-bold underline">send us a message</Link>
          {' '}or place a new order.
        </Box>
      )}

      {paidFull && <Box tone="green"><b>Paid in full online. Thank you!</b> Nothing is due on delivery. We will reach out to you to arrange the delivery.</Box>}
      {online && pay === 'back' && !paidFull && <Box tone="amber">We have not received a payment confirmation yet. If you just paid, it can take a few minutes: reload this page. With Fawry or Aman, it appears after you pay the voucher at the shop.</Box>}
      {online && order.status === 'pending' && !paid && !waiting && <Box tone="green">Prefer to pay online in full (card, wallet, Fawry, instalments)? The button appears on this page as soon as we confirm your items are available. Online payment is for Pulse Gear's own items only, not for items listed by clients.</Box>}
      {online && order.status === 'approved' && !paid && !waiting && !paidFull && ownItems && <PayOnline code={order.code} token={t} total={order.total_egp} />}
      {paid && <Box tone="green"><b>Deposit received. Thank you!</b> We will reach out to you to arrange the delivery. Delivery takes about 1 to 2 weeks.</Box>}
      {waiting && <Box tone="green"><b>We received your receipt</b> and are checking it. Once your payment is confirmed, we will reach out to you to arrange the delivery. Delivery takes about 1 to 2 weeks. You do not need to do anything else.</Box>}
      {lastRejected && <Box tone="red">We could not match your receipt to a payment{lastRejected.note ? `: ${lastRejected.note}` : '.'} Please send a new receipt below or message us.</Box>}

      {(order.status === 'pending' || order.status === 'approved') && !paid && !waiting && !paidFull && (
        <PaymentOptions code={order.code} token={t} total={order.total_egp} deposit={deposit} phone={order.phone} />
      )}

      {order.status === 'pending' && <CancelMyOrder code={order.code} token={t} />}

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
        <h2 className="text-lg font-black text-white">Your items</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {(items ?? []).map((i, idx) => (
            <li key={idx} className="flex justify-between gap-3 text-zinc-300">
              <span>{String(i.title)}{i.color_name ? ` (${String(i.color_name)})` : ''} × {i.quantity}{i.note ? <span className="block text-xs text-zinc-500">Note: {String(i.note)}</span> : null}</span>
              <span className="shrink-0 text-white">{egp(Number(i.unit_price_egp) * Number(i.quantity) - Number(i.discount_egp || 0))}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-zinc-800 pt-3 text-sm font-bold text-white"><span>Total</span><span>{egp(order.total_egp)}</span></p>
        <p className="mt-2 text-sm text-zinc-400">Delivering to: {order.address}</p>
      </section>

      <p className="mt-6 text-sm text-zinc-500">
        Questions? <Link href={`/contact?order=${order.code}`} className="text-red-400 hover:text-red-300">Send us a message</Link>. Save this page or your order ID.
      </p>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="container-x max-w-2xl py-10 md:py-14">{children}</div>
}

function Missing() {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center">
      <p className="text-lg font-bold text-white">We could not find this order</p>
      <p className="mt-1 text-zinc-400">Open the link we showed you after you confirmed, or track it with your order ID.</p>
      <Link href="/track-order" className="mt-4 inline-block rounded-full bg-red-600 px-6 py-3 font-bold text-white hover:bg-red-500">Track an order</Link>
    </div>
  )
}

function Box({ tone, children }: { tone: 'green' | 'amber' | 'red'; children: React.ReactNode }) {
  const c = tone === 'green' ? 'border-green-800 bg-green-900/20 text-green-200' : tone === 'amber' ? 'border-amber-800 bg-amber-900/20 text-amber-200' : 'border-red-800 bg-red-900/20 text-red-200'
  return <p className={`mt-4 rounded-xl border px-4 py-3 text-sm ${c}`}>{children}</p>
}
