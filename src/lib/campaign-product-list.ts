// src/lib/campaign-product-list.ts
// Which products the campaign editor lists. Pure, so it is easy to test.
//  - "chosen": only the products already in the campaign (what you want to see when you edit one)
//  - "all":    every product you could add. Sold products are not offered (they cannot be bought), unless they are already chosen.

export type CampaignView = 'chosen' | 'all'

type P = { id: number; title: string; brand: string | null; category: string | null; status: string }

export function campaignProductList<T extends P>(products: T[], chosen: ReadonlySet<number>, view: CampaignView, search: string, category: string): T[] {
  const q = search.trim().toLowerCase()
  return products.filter((p) => {
    if (view === 'chosen' ? !chosen.has(p.id) : p.status === 'sold' && !chosen.has(p.id)) return false
    if (category && p.category !== category) return false
    return !q || `${p.title} ${p.brand ?? ''}`.toLowerCase().includes(q)
  })
}

/** Number of products you could still add (sold ones are not offered). */
export const addableCount = (products: P[], chosen: ReadonlySet<number>) => products.filter((p) => !chosen.has(p.id) && p.status !== 'sold').length
