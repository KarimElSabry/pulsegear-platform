// src/lib/eur-rate-history.ts
// The euro rate, remembered day by day (table eur_rate_history), so the pricing page can compare this week with
// last week without you typing the old rate. The pure helpers need no database; the two db functions tolerate a missing table.

import type { SupabaseClient } from '@supabase/supabase-js'

export type RatePoint = { day: string; rate: number; source: string | null }

/** Calendar day in Egypt, YYYY-MM-DD. */
export function cairoDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

const dayNo = (day: string) => { const [y, m, d] = day.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000) }
export const ageInDays = (day: string, today: string) => dayNo(today) - dayNo(day)

/** The record closest to exactly `target` days old, within [min, max] days. On a tie the older one wins. */
export function pickNear(points: RatePoint[], today: string, target: number, min: number, max: number): RatePoint | null {
  let best: RatePoint | null = null
  for (const p of points) {
    const age = ageInDays(p.day, today)
    if (age < min || age > max) continue
    if (!best) { best = p; continue }
    const a = Math.abs(age - target); const b = Math.abs(ageInDays(best.day, today) - target)
    if (a < b || (a === b && age > ageInDays(best.day, today))) best = p
  }
  return best
}

export type WeekCompare = {
  /** the rate about a week ago, or null when nothing was recorded yet */
  previous: number | null
  previousDay: string | null
  /** percent move from then to now, one decimal */
  changePct: number | null
  basis: 'history' | 'last-check' | null
}

/**
 * This week against last week. Uses the recorded history (5 to 14 days old, nearest to 7); if there is none yet it falls back to the rate
 * the weekly check stored last time (pricing_settings.last_rate), as long as that check was 5 to 14 days ago.
 */
export function compareWeek(rate: number, points: RatePoint[], today: string, lastCheck?: { rate: number | null; at: string | null }): WeekCompare {
  const pct = (prev: number) => Math.round(((rate - prev) / prev) * 1000) / 10
  const hit = pickNear(points, today, 7, 5, 14)
  if (hit) return { previous: hit.rate, previousDay: hit.day, changePct: pct(hit.rate), basis: 'history' }
  if (lastCheck?.rate && lastCheck.rate > 0 && lastCheck.at) {
    const day = cairoDay(new Date(lastCheck.at))
    const age = ageInDays(day, today)
    if (age >= 5 && age <= 14) return { previous: lastCheck.rate, previousDay: day, changePct: pct(lastCheck.rate), basis: 'last-check' }
  }
  return { previous: null, previousDay: null, changePct: null, basis: null }
}

/** The rate of each of the last `weeks` weeks (today, a week ago, two weeks ago, ...), as far as it was recorded. */
export function weeklyPoints(points: RatePoint[], today: string, weeks = 6): { weeksAgo: number; point: RatePoint | null }[] {
  const out: { weeksAgo: number; point: RatePoint | null }[] = []
  for (let w = 0; w < weeks; w++) out.push({ weeksAgo: w, point: pickNear(points, today, w * 7, Math.max(0, w * 7 - 3), w * 7 + 3) })
  return out
}

const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === 'PGRST205' || e.code === '42P01' || /eur_rate_history/.test(e.message ?? ''))

/** Saves today's rate once per day (the first one of the day stays). Returns false when it could not (for example before the migration). */
export async function recordRate(db: SupabaseClient, rate: number | null, source: string | null, now: Date = new Date()): Promise<boolean> {
  if (!rate || !(rate > 0)) return false
  try {
    const { error } = await db.from('eur_rate_history').upsert({ day: cairoDay(now), rate, source }, { onConflict: 'day', ignoreDuplicates: true })
    if (error) { if (!missing(error)) console.error('[eur-rate-history] save failed:', error.message); return false }
    return true
  } catch { return false }
}

/** The recorded days, newest first. `ready` is false when the table does not exist yet. */
export async function loadRateHistory(db: SupabaseClient, limit = 90): Promise<{ ready: boolean; points: RatePoint[] }> {
  try {
    const { data, error } = await db.from('eur_rate_history').select('day, rate, source').order('day', { ascending: false }).limit(limit)
    if (error) return { ready: !missing(error), points: [] }
    return { ready: true, points: ((data ?? []) as Record<string, unknown>[]).map((r) => ({ day: String(r.day).slice(0, 10), rate: Number(r.rate), source: (r.source as string) ?? null })).filter((p) => p.rate > 0) }
  } catch { return { ready: false, points: [] } }
}
