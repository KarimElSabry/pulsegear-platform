// src/lib/require-user.ts
// The signed-in customer of the current request (from the Supabase session cookie), or null. Server only.
// Sellers and buyers of the marketplace must have a CONFIRMED email, so a throw-away address cannot be used to send listings.

import { createServerSupabaseClient } from '@/lib/supabase-server'

export type SessionUser = { id: string; email: string | null; confirmed: boolean }

export async function currentUser(): Promise<SessionUser | null> {
  const auth = await createServerSupabaseClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return null
  return { id: user.id, email: user.email ?? null, confirmed: !!user.email_confirmed_at }
}

/** The user, or an explanation of what is missing. */
export async function requireConfirmedUser(): Promise<{ ok: true; user: SessionUser } | { ok: false; status: 401 | 403; message: string }> {
  const user = await currentUser()
  if (!user) return { ok: false, status: 401, message: 'Please log in first.' }
  if (!user.confirmed) return { ok: false, status: 403, message: 'Please confirm your email address first (open the email we sent you), then try again.' }
  return { ok: true, user }
}
