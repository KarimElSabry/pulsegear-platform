import { describe, expect, it } from 'vitest'
import { addableCount, campaignProductList } from '../campaign-product-list'

const P = (id: number, title: string, status = 'available', category: string | null = 'Watches', brand: string | null = null) => ({ id, title, status, category, brand })
const list = [P(1, 'Polar Pacer'), P(2, 'Garmin Venu', 'sold'), P(3, 'Polar Loop', 'reserved', 'Bands'), P(4, 'Coros Pace', 'sold', 'Watches', 'Coros')]
const ids = (r: { id: number }[]) => r.map((p) => p.id)

describe('campaignProductList', () => {
  it('all view does not offer sold products', () => {
    expect(ids(campaignProductList(list, new Set(), 'all', '', ''))).toEqual([1, 3])
  })
  it('a sold product that is already in the campaign stays visible in the all view (so it can be removed)', () => {
    expect(ids(campaignProductList(list, new Set([2]), 'all', '', ''))).toEqual([1, 2, 3])
  })
  it('chosen view shows only what is in the campaign, sold or not', () => {
    expect(ids(campaignProductList(list, new Set([1, 2]), 'chosen', '', ''))).toEqual([1, 2])
    expect(campaignProductList(list, new Set(), 'chosen', '', '')).toEqual([])
  })
  it('search (title or brand, any case) and category narrow both views', () => {
    expect(ids(campaignProductList(list, new Set([1, 3]), 'chosen', 'LOOP', ''))).toEqual([3])
    expect(ids(campaignProductList(list, new Set(), 'all', '', 'Bands'))).toEqual([3])
    expect(ids(campaignProductList(list, new Set([4]), 'all', 'coros', ''))).toEqual([4])
  })
  it('counts the products you can still add', () => {
    expect(addableCount(list, new Set([1]))).toBe(1)
  })
})
