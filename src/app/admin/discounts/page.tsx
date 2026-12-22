// src/app/admin/discounts/page.tsx

import { createClient } from '@supabase/supabase-js'
import DiscountsClient from './DiscountsClient'


export const dynamic = 'force-dynamic'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export default async function DiscountsPage() {
  const { data: codes, error } = await supabase
    .from('discount_codes')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    return (
      <div className="p-6 text-red-400">
        ❌ Failed to load discount codes: {error.message}
      </div>
    )
  }

  const { data: prods } = await supabase.from('products').select('id, title, brand, status').neq('status', 'sold').order('brand').order('title').limit(600)
  const products = (prods ?? []) as { id: number; title: string; brand: string | null; status: string }[]
  const brands = [...new Set(products.map((p) => (p.brand ?? '').trim()).filter(Boolean))].sort()
  return <DiscountsClient initialCodes={codes ?? []} brands={brands} products={products.map((p) => ({ id: p.id, title: p.title, brand: p.brand }))} />
}