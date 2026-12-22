// src/lib/discount-scope.ts
// A discount code can be limited to some brands and/or some products. No limits at all = every item (the old behaviour).
// An item qualifies when its brand is in the brand list OR its id is in the product list.

export type CodeScope = { brands: string[] | null; productIds: number[] | null }

export const NO_SCOPE: CodeScope = { brands: null, productIds: null }

export function scopeOf(row: { scope_brands?: unknown; scope_product_ids?: unknown } | null | undefined): CodeScope {
  const brands = Array.isArray(row?.scope_brands) ? (row!.scope_brands as unknown[]).map((b) => String(b).trim().toLowerCase()).filter(Boolean) : []
  const ids = Array.isArray(row?.scope_product_ids) ? (row!.scope_product_ids as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0) : []
  return { brands: brands.length ? brands : null, productIds: ids.length ? ids : null }
}

export const isScoped = (s: CodeScope) => s.brands !== null || s.productIds !== null

export function codeAppliesTo(s: CodeScope, item: { id: number; brand?: string | null }): boolean {
  if (!isScoped(s)) return true
  return (s.productIds?.includes(Number(item.id)) ?? false) || (s.brands?.includes((item.brand ?? '').trim().toLowerCase()) ?? false)
}

/** What the admin typed or ticked, as clean columns (null = no limit). */
export function cleanScopeInput(raw: { brands?: unknown; productIds?: unknown }): { scope_brands: string[] | null; scope_product_ids: number[] | null } {
  const s = scopeOf({ scope_brands: raw.brands, scope_product_ids: raw.productIds })
  const brands = Array.isArray(raw.brands) ? [...new Set((raw.brands as unknown[]).map((b) => String(b).trim()).filter(Boolean))].slice(0, 50) : []
  return { scope_brands: brands.length ? brands : null, scope_product_ids: s.productIds ? [...new Set(s.productIds)].slice(0, 500) : null }
}

export function scopeLabel(row: { scope_brands?: unknown; scope_product_ids?: unknown }): string {
  const s = scopeOf(row)
  if (!isScoped(s)) return 'All items'
  const parts = [] as string[]
  if (row.scope_brands && s.brands) parts.push((row.scope_brands as string[]).join(', '))
  if (s.productIds) parts.push(`${s.productIds.length} product${s.productIds.length === 1 ? '' : 's'}`)
  return `Only: ${parts.join(' + ')}`
}
