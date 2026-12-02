import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { FakeDb } from './fakeDb'
import { ageInDays, cairoDay, compareWeek, loadRateHistory, pickNear, recordRate, weeklyPoints, type RatePoint } from '../eur-rate-history'

const asDb = (f: FakeDb) => f as unknown as SupabaseClient
const pt = (day: string, rate: number): RatePoint => ({ day, rate, source: 'live' })

describe('days', () => {
  it('uses the Egypt calendar day', () => {
    expect(cairoDay(new Date('2026-12-01T22:30:00Z'))).toBe('2026-12-02') // 00:30 in Cairo
    expect(ageInDays('2026-11-25', '2026-12-02')).toBe(7)
  })
})

describe('compareWeek', () => {
  const today = '2026-12-02'
  it('compares with the record about a week old and shows the move', () => {
    const r = compareWeek(52.5, [pt('2026-12-01', 52), pt('2026-11-25', 50), pt('2026-11-18', 49)], today)
    expect(r).toEqual({ previous: 50, previousDay: '2026-11-25', changePct: 5, basis: 'history' })
  })
  it('picks the record nearest to 7 days, not just any old one', () => {
    expect(pickNear([pt('2026-11-20', 1), pt('2026-11-26', 2)], today, 7, 5, 14)?.rate).toBe(2)
  })
  it('ignores records that are too new or too old', () => {
    expect(compareWeek(52, [pt('2026-12-01', 51), pt('2026-11-10', 40)], today).previous).toBeNull()
  })
  it('falls back to the rate of the last weekly check', () => {
    const r = compareWeek(51, [], today, { rate: 50, at: '2026-11-25T05:47:00Z' })
    expect(r).toMatchObject({ previous: 50, changePct: 2, basis: 'last-check', previousDay: '2026-11-25' })
  })
  it('does not use a last check that is too old or missing', () => {
    expect(compareWeek(51, [], today, { rate: 50, at: '2026-10-01T05:47:00Z' }).previous).toBeNull()
    expect(compareWeek(51, [], today, { rate: null, at: null }).previous).toBeNull()
    expect(compareWeek(51, [], today).basis).toBeNull()
  })
  it('lists the last weeks', () => {
    const w = weeklyPoints([pt('2026-12-02', 52), pt('2026-11-25', 50)], today, 3)
    expect(w.map((x) => x.point?.rate ?? null)).toEqual([52, 50, null])
  })
})

describe('recordRate / loadRateHistory', () => {
  it('saves one record per day and keeps the first of the day', async () => {
    const f = new FakeDb()
    const now = new Date('2026-12-02T09:00:00Z')
    expect(await recordRate(asDb(f), 51.2, 'live', now)).toBe(true)
    await recordRate(asDb(f), 53, 'live', new Date('2026-12-02T15:00:00Z'))
    expect(f.rows('eur_rate_history')).toHaveLength(1)
    expect(f.rows('eur_rate_history')[0]).toMatchObject({ day: '2026-12-02', rate: 51.2 })
    await recordRate(asDb(f), 52, 'live', new Date('2026-12-03T09:00:00Z'))
    const h = await loadRateHistory(asDb(f))
    expect(h.ready).toBe(true)
    expect(h.points.map((p) => p.day)).toEqual(['2026-12-03', '2026-12-02'])
  })
  it('records nothing without a usable rate', async () => {
    const f = new FakeDb()
    expect(await recordRate(asDb(f), null, null)).toBe(false)
    expect(await recordRate(asDb(f), 0, 'live')).toBe(false)
    expect(f.rows('eur_rate_history')).toHaveLength(0)
  })
  it('tolerates the table not existing yet', async () => {
    const f = new FakeDb(); f.failing.add('eur_rate_history')
    expect(await recordRate(asDb(f), 51, 'live')).toBe(false)
    expect(await loadRateHistory(asDb(f))).toEqual({ ready: false, points: [] })
  })
})
