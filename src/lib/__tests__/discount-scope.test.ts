import { describe, expect, it } from 'vitest'
import { codeAppliesTo, cleanScopeInput, scopeLabel, scopeOf } from '../discount-scope'

describe('discount code scope', () => {
  it('no limits means every item', () => {
    expect(codeAppliesTo(scopeOf({}), { id: 1, brand: 'Garmin' })).toBe(true)
    expect(codeAppliesTo(scopeOf({ scope_brands: [], scope_product_ids: [] }), { id: 1 })).toBe(true)
  })
  it('a brand list matches the brand, whatever the capital letters', () => {
    const s = scopeOf({ scope_brands: ['Polar'] })
    expect(codeAppliesTo(s, { id: 5, brand: ' polar ' })).toBe(true)
    expect(codeAppliesTo(s, { id: 5, brand: 'Garmin' })).toBe(false)
    expect(codeAppliesTo(s, { id: 5, brand: null })).toBe(false)
  })
  it('brands and products work together (either one qualifies)', () => {
    const s = scopeOf({ scope_brands: ['Polar'], scope_product_ids: [9] })
    expect(codeAppliesTo(s, { id: 9, brand: 'Garmin' })).toBe(true)
    expect(codeAppliesTo(s, { id: 8, brand: 'Garmin' })).toBe(false)
  })
  it('cleans what the admin sends', () => {
    expect(cleanScopeInput({ brands: [' Polar ', 'Polar', ''], productIds: ['3', 3, 'x', -1] })).toEqual({ scope_brands: ['Polar'], scope_product_ids: [3] })
    expect(cleanScopeInput({})).toEqual({ scope_brands: null, scope_product_ids: null })
    expect(scopeLabel({ scope_brands: ['Polar'], scope_product_ids: [1, 2] })).toBe('Only: Polar + 2 products')
  })
})
