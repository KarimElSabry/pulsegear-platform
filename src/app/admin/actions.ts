// src/app/admin/actions.ts

'use server'

import { assertAdmin } from '@/lib/admin-auth'
import { revalidatePath } from 'next/cache'
import { ProductService } from '@/services/productService'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { parseVariantsField, saveOptionsForNewProduct } from '@/lib/variant-service'
import { createClient } from '@supabase/supabase-js'
import type { ProductCondition, ProductStatus } from '@/types/product'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

interface SyncResult {
  checked: number
  sold: number
  errors: number
  results: Array<{
    id: number
    title: string
    sold: boolean
    priceChanged: boolean
    newPrice: number | null
    error?: string
  }>
}

export async function deleteProduct(id: number): Promise<void> {
  await assertAdmin()
  await ProductService.deleteProduct(id)
  revalidatePath('/admin/products')
}

export async function updateProductStatus(id: number, status: ProductStatus): Promise<void> {
  await assertAdmin()
  await ProductService.updateStatus(id, status)
  revalidatePath('/admin/products')
  revalidatePath('/admin/reservations')
  revalidatePath('/products')
  revalidatePath('/sold')
  revalidatePath(`/products/${id}`)
  revalidatePath('/', 'layout')
}

export async function setProductHidden(id: number, hidden: boolean): Promise<{ ok: boolean; message: string }> {
  await assertAdmin()
  const { error } = await createAdminSupabaseClient().from('products').update({ hidden }).eq('id', id)
  if (error) return { ok: false, message: `Not saved: ${error.message}. Did you run 20261229_04_hidden_products.sql?` }
  revalidatePath('/', 'layout')
  return { ok: true, message: '' }
}

export async function triggerVintedSync(): Promise<SyncResult> {
  await assertAdmin()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!appUrl) throw new Error('NEXT_PUBLIC_APP_URL is not defined')

  const res = await fetch(`${appUrl}/api/check-vinted-status`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    cache: 'no-store',
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body?.error ?? `Request failed with status ${res.status}`)
  }

  revalidatePath('/admin/products')
  return res.json()
}

// Next free Product ID: highest small numeric ID in use + 1. Real Vinted IDs (10 digits) are ignored
// so manually typed or old Vinted IDs don't push the counter into the billions.
export async function getNextProductId(): Promise<string> {
  await assertAdmin()
  const { data, error } = await supabase.from('products').select('vinted_id').not('vinted_id', 'is', null)
  if (error) throw new Error(error.message)

  let max = 0
  for (const row of data ?? []) {
    const raw = String(row.vinted_id ?? '').trim()
    if (!/^\d{1,8}$/.test(raw)) continue
    max = Math.max(max, Number(raw))
  }
  return String(max + 1)
}

export async function addProduct(formData: FormData): Promise<void> {
  await assertAdmin()
  const imagesRaw = formData.get('images') as string
  const imageUrls = imagesRaw
    ? imagesRaw.split('\n').map((url) => url.trim()).filter(Boolean)
    : []

  const sourceUrl = (formData.get('source_url') as string) || undefined

  const validConditions: ProductCondition[] = [
    'New with tags',
    'New without tags',
    'Very good',
    'Good',
    'Satisfactory',
  ]

  const conditionRaw = formData.get('condition') as string
  const condition = validConditions.includes(conditionRaw as ProductCondition)
    ? (conditionRaw as ProductCondition)
    : undefined

  // colors and/or sizes typed while adding: checked before anything is created
  const options = parseVariantsField(formData.get('variants'))
  if ('error' in options) throw new Error(options.error)

  const isReservable = formData.get('is_reservable') === 'true'
  const vintedId = (formData.get('vinted_id') as string)?.trim() || (await getNextProductId())

  let created: { id?: number } | null = null
  try {
    created = await ProductService.createProduct(
      {
        title: formData.get('title') as string,
        description: (formData.get('description') as string) || undefined,
        price_egp: parseFloat(formData.get('price') as string),
        original_price: formData.get('original_price')
          ? parseFloat(formData.get('original_price') as string)
          : undefined,
        brand: (formData.get('brand') as string) || undefined,
        size: (formData.get('size') as string) || undefined,
        condition,
        category: (formData.get('category') as string) || undefined,
        source: sourceUrl?.includes('vinted') ? 'vinted' : 'manual',
        source_url: sourceUrl,
        status: 'available',
        is_reservable: isReservable,
        client_listing: formData.get('client_listing') === 'on',
        vinted_id: vintedId,
      },
      imageUrls
    )
  } catch (error: any) {
    const code = error?.code
    const message = error?.message || ''

    if (code === '23505' || message.includes('products_vinted_id_key')) {
      throw new Error(`This Product ID is already in use. Duplicate ID: ${vintedId}`)
    }

    throw new Error(message || 'Failed to add product')
  }

  if (options.rows.length > 0) {
    if (!created?.id) throw new Error('The product was added, but its colors/sizes could not be saved. Add them in Manage Products > Edit.')
    const saved = await saveOptionsForNewProduct(createAdminSupabaseClient(), created.id, options.rows, (id) => ProductService.deleteProduct(id))
    if (!saved.ok) throw new Error(saved.message)
  }

  revalidatePath('/admin')
  revalidatePath('/admin/products')
}

export async function addSale(formData: FormData): Promise<void> {
  await assertAdmin()
  const originalEur = parseFloat(formData.get('original_eur') as string)
  const shippingEur = parseFloat(formData.get('shipping_eur') as string) || 0
  const exchangeRate = parseFloat(formData.get('exchange_rate') as string)
  const sellingPrice = parseFloat(formData.get('selling_price_egp') as string)

  const costEgp = (originalEur + shippingEur) * exchangeRate
  const profitEgp = sellingPrice - costEgp
  const profitMarginPct = costEgp > 0 ? (profitEgp / costEgp) * 100 : 0

  const { error } = await supabase.from('sales').insert({
    product_name: formData.get('product_name'),
    original_eur: originalEur,
    shipping_eur: shippingEur,
    exchange_rate: exchangeRate,
    cost_egp: Math.round(costEgp * 100) / 100,
    selling_price_egp: sellingPrice,
    profit_egp: Math.round(profitEgp * 100) / 100,
    profit_margin_pct: Math.round(profitMarginPct * 100) / 100,
    sale_channel: formData.get('sale_channel'),
    sale_date: formData.get('sale_date'),
    notes: formData.get('notes') || null,
  })

  if (error) throw new Error(error.message)

  revalidatePath('/admin')
  revalidatePath('/admin/analytics')
  revalidatePath('/admin/sales')
}