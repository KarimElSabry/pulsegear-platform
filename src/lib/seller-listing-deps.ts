// src/lib/seller-listing-deps.ts
// The real outside world for seller-listing-service: shop products, file storage, email and Telegram.
// Server only. Kept apart so the service itself stays testable without any of this.

import { randomUUID } from 'crypto'
import { createAdminSupabaseClient } from '@/lib/supabase'
import { ProductService } from '@/services/productService'
import { sendTransactionalEmail } from '@/lib/brevo'
import { sendTelegramMessage } from '@/lib/telegram'
import { stripMetadata } from '@/lib/image-metadata'
import { priceDropAlert } from '@/lib/seller-emails'
import { PRIVATE_BUCKET, SHOP_CATEGORY, type Deps } from '@/lib/seller-listing-service'
import type { Product } from '@/types/product'

export const SHOP_BUCKET = 'product-images'
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '')

export function liveDeps(): Deps {
  const db = createAdminSupabaseClient()
  return {
    siteUrl: siteUrl(),
    email: (to, m) => (to ? sendTransactionalEmail({ to, subject: m.subject, html: m.html }) : Promise.resolve(false)),
    notify: (html) => sendTelegramMessage(html),

    async copyPhotoToShop(privatePath) {
      try {
        const { data, error } = await db.storage.from(PRIVATE_BUCKET).download(privatePath)
        if (error || !data) return null
        const clean = stripMetadata(new Uint8Array(await data.arrayBuffer())) // location, camera and date data never reach the shop
        if (!clean) return null
        const ext = clean.format === 'jpeg' ? 'jpg' : clean.format
        const mime = clean.format === 'jpeg' ? 'image/jpeg' : `image/${clean.format}`
        const path = `client/${Date.now()}-${randomUUID()}.${ext}`
        const up = await db.storage.from(SHOP_BUCKET).upload(path, clean.bytes, { contentType: mime, upsert: false })
        if (up.error) return null
        return db.storage.from(SHOP_BUCKET).getPublicUrl(path).data.publicUrl
      } catch { return null }
    },

    async createProduct(p, imageUrls) {
      const product = {
        title: p.title, description: p.description, brand: p.brand, category: SHOP_CATEGORY, condition: p.condition as Product['condition'],
        price_egp: p.price_egp, status: 'available', is_reservable: false, client_listing: true, featured: false, is_deal: false, discount_enabled: false,
      } as Omit<Product, 'id' | 'created_at'>
      const created = await ProductService.createProduct(product, imageUrls)
      if (!created?.id) throw new Error('The product could not be created')
      return { id: created.id, slug: created.slug ?? '' }
    },

    async updateProduct(id, patch) {
      const { error } = await db.from('products').update(patch).eq('id', id)
      if (error) throw new Error(error.message)
    },

    async setProductStatus(id, status, reservedUntil) {
      if (status === 'sold') { await ProductService.updateStatus(id, 'sold'); return }
      const { error } = await db.from('products').update({ status, reserved_until: status === 'reserved' ? reservedUntil ?? null : null, sold_at: null }).eq('id', id)
      if (error) throw new Error(error.message)
    },

    async removeProduct(id) {
      try { await ProductService.deleteProduct(id); return 'deleted' } catch { /* it has orders or other records: hide it instead of deleting history */ }
      await db.from('products').update({ status: 'out_of_stock', reserved_until: null }).eq('id', id)
      return 'hidden'
    },

    async addProductImages(productId, urls) {
      const { data } = await db.from('product_images').select('display_order').eq('product_id', productId)
      let order = ((data as { display_order: number }[]) ?? []).reduce((m, r) => Math.max(m, Number(r.display_order) + 1), 0)
      await db.from('product_images').insert(urls.map((image_url) => ({ product_id: productId, image_url, is_primary: false, display_order: order++ })))
    },

    async removeProductImages(productId, urls) {
      if (urls.length) await db.from('product_images').delete().eq('product_id', productId).in('image_url', urls)
      // a primary photo may have just left: promote the first remaining one
      const { data } = await db.from('product_images').select('id, is_primary, display_order').eq('product_id', productId).order('display_order', { ascending: true })
      const rows = (data as { id: number; is_primary: boolean }[]) ?? []
      if (rows.length && !rows.some((r) => r.is_primary)) await db.from('product_images').update({ is_primary: true }).eq('id', rows[0].id)
    },

    async deletePrivateFiles(paths) {
      if (paths.length) await db.storage.from(PRIVATE_BUCKET).remove(paths)
    },

    async priceDropAlert(productId, title, oldPrice, newPrice) {
      const { data } = await db.from('wishlist_items').select('user_id').eq('product_id', productId)
      const ids = [...new Set(((data as { user_id: string | null }[]) ?? []).map((r) => r.user_id).filter((v): v is string => !!v))].slice(0, 300)
      let sent = 0
      const mail = priceDropAlert(title, oldPrice, newPrice, `${siteUrl()}/products/${productId}`)
      for (const id of ids) {
        const { data: u } = await db.auth.admin.getUserById(id)
        const email = u?.user?.email
        if (email && (await sendTransactionalEmail({ to: email, subject: mail.subject, html: mail.html }))) sent++
      }
      return sent
    },
  }
}
