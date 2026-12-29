// src/app/confirm-delivery/[token]/actions.ts
// Public: no login. The secret link is the key. The customer must type a name, sign and press the button, so email scanners cannot confirm by accident.

'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { rateLimit } from '@/lib/rate-limit'
import { confirmDelivery, TOKEN_SHAPE } from '@/lib/delivery-confirm'
import { sendTelegramMessage } from '@/lib/telegram'

export type SignState = { error: string } | null

export async function signReceipt(_prev: SignState, formData: FormData): Promise<SignState> {
  const token = String(formData.get('token') ?? '')
  if (!TOKEN_SHAPE.test(token)) return { error: 'This link is not valid.' }
  if (formData.get('consent') !== 'on') return { error: 'Please tick the box to confirm you received the order.' }
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
  if (!rateLimit(`confirm-delivery:${ip}`, 10, 10 * 60_000)) return { error: 'Too many tries. Please wait a few minutes.' }
  const result = await confirmDelivery(createAdminSupabaseClient(), token,
    { ip, agent: h.get('user-agent') ?? '', name: String(formData.get('name') ?? ''), signature: String(formData.get('signature') ?? '') }, { notify: sendTelegramMessage })
  if (result === 'bad_name') return { error: 'Please type your full name.' }
  if (result === 'bad_signature') return { error: 'Please sign in the box with your finger or mouse.' }
  if (result === 'not_found') return { error: 'This link is not valid.' }
  revalidatePath(`/confirm-delivery/${token}`)
  revalidatePath('/admin/orders'); revalidatePath('/admin/receipts')
  return null
}
