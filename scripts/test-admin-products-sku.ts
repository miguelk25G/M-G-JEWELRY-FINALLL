import test from "node:test"
import assert from "node:assert/strict"
import { createAdminProductService } from "../lib/admin-products"
import {
  CATALOG_METADATA_SETTINGS_ID,
  formatAdminErrorMessage,
  isSoftDeletedSlug,
} from "../lib/inventory"

interface MockProductRow {
  id: string
  name: string
  nameEs: string | null
  slug: string
  description: string
  descriptionEs: string | null
  price: number
  comparePrice: number | null
  currency: string
  metalType: string
  karat: string | null
  stoneType: string
  category: string
  images: string
  isFeatured: boolean
  isActive: boolean
  isBestSeller: boolean
  inventoryQty: number
  weight: number | null
  length: number | null
  sizes: string | null
  createdAt: Date
  updatedAt: Date
}

interface MockVariantRow {
  id: string
  productId: string
  size: string
  variantType: string
  price: number
  comparePrice: number | null
  weight: number | null
  sku: string | null
  inventoryQty: number
  isActive: boolean
  sortOrder: number
}

interface MockOrderItemRow {
  id: string
  orderId: string
  productId: string | null
  name: string
  price: number
  quantity: number
  order: {
    id: string
    status: string
    paymentStatus: string
  }
}

function createInMemoryDb() {
  let seq = 1
  const products = new Map<string, MockProductRow>()
  const variants = new Map<string, MockVariantRow>()
  const settings = new Map<string, { id: string; siteName: string; shippingInfo: string }>()
  const orderItems: MockOrderItemRow[] = []

  const db = {
    _state: { products, variants, settings, orderItems },
    product: {
      async findUnique({ where }: any) {
        if (where?.id) return products.get(where.id) || null
        if (where?.slug) {
          for (const p of products.values()) {
            if (p.slug === where.slug) return p
          }
        }
        return null
      },
      async findMany({ where }: any = {}) {
        let list = Array.from(products.values())
        if (where?.NOT?.slug?.startsWith) {
          const prefix = where.NOT.slug.startsWith
          list = list.filter((p) => !p.slug.startsWith(prefix))
        }
        if (where?.slug?.startsWith) {
          const prefix = where.slug.startsWith
          list = list.filter((p) => p.slug.startsWith(prefix))
        }
        return list
      },
      async create({ data }: any) {
        for (const p of products.values()) {
          if (p.slug === data.slug) {
            const err: any = new Error("Unique constraint failed on the fields: (`slug`)")
            err.code = "P2002"
            throw err
          }
        }
        const id = data.id || `prod_${seq++}`
        const now = new Date()
        const row: MockProductRow = {
          id,
          name: data.name,
          nameEs: data.nameEs ?? null,
          slug: data.slug,
          description: data.description,
          descriptionEs: data.descriptionEs ?? null,
          price: data.price,
          comparePrice: data.comparePrice ?? null,
          currency: data.currency || "USD",
          metalType: data.metalType || "Yellow Gold",
          karat: data.karat ?? null,
          stoneType: data.stoneType || "none",
          category: data.category,
          images: data.images,
          isFeatured: Boolean(data.isFeatured),
          isActive: data.isActive === undefined ? true : Boolean(data.isActive),
          isBestSeller: Boolean(data.isBestSeller),
          inventoryQty: data.inventoryQty ?? 0,
          weight: data.weight ?? null,
          length: data.length ?? null,
          sizes: data.sizes ?? null,
          createdAt: now,
          updatedAt: now,
        }
        products.set(id, row)
        return row
      },
      async update({ where, data }: any) {
        const existing = products.get(where.id)
        if (!existing) throw new Error("Product not found.")
        if (data.slug && data.slug !== existing.slug) {
          for (const p of products.values()) {
            if (p.id !== existing.id && p.slug === data.slug) {
              const err: any = new Error("Unique constraint failed on the fields: (`slug`)")
              err.code = "P2002"
              throw err
            }
          }
        }
        const updated: MockProductRow = {
          ...existing,
          ...data,
          updatedAt: new Date(),
        }
        products.set(existing.id, updated)
        return updated
      },
      async delete() {
        throw new Error("Hard delete should never be called by softDeleteProduct.")
      },
    },
    productVariant: {
      async findMany({ where }: any = {}) {
        let list = Array.from(variants.values())
        if (where?.productId) {
          if (typeof where.productId === "string") {
            list = list.filter((v) => v.productId === where.productId)
          } else if (where.productId.not) {
            list = list.filter((v) => v.productId !== where.productId.not)
          }
        }
        return list.sort((a, b) => a.sortOrder - b.sortOrder)
      },
      async deleteMany({ where }: any = {}) {
        for (const [id, v] of Array.from(variants.entries())) {
          if (where?.productId && v.productId !== where.productId) continue
          if (where?.id?.notIn && where.id.notIn.includes(id)) continue
          variants.delete(id)
        }
      },
      async upsert({ where, update, create }: any) {
        const existing = variants.get(where.id)
        const next: MockVariantRow = existing ? { ...existing, ...update } : { ...create }
        variants.set(next.id, next)
        return next
      },
    },
    orderItem: {
      async findMany({ where }: any = {}) {
        return orderItems.filter((item) => !where?.productId || item.productId === where.productId)
      },
    },
    collectionProduct: {
      async findMany() {
        return []
      },
    },
    siteSettings: {
      async findUnique({ where }: any) {
        return settings.get(where.id) || null
      },
      async upsert({ where, update, create }: any) {
        const existing = settings.get(where.id)
        const next = existing ? { ...existing, ...update } : { ...create }
        settings.set(where.id, next)
        return next
      },
    },
  }

  return db
}

test("Orphaned SKU from previously hard-deleted FE product is ignored and auto-pruned", async () => {
  const db = createInMemoryDb()
  // Simulate production ghost state: old product FE was hard-deleted from Product table,
  // but its SKU stayed behind inside SiteSettings (product_catalog_meta).
  db._state.settings.set(CATALOG_METADATA_SETTINGS_ID, {
    id: CATALOG_METADATA_SETTINGS_ID,
    siteName: "M&G Jewelry Catalog Metadata",
    shippingInfo: JSON.stringify({
      lowStockThreshold: 3,
      products: {
        cmo_old_hard_deleted_fe: {
          sku: "fe-14k-earrings-R17020:620:P",
          material: "14K",
          metalColor: "Yellow Gold",
        },
      },
    }),
  })

  const service = createAdminProductService(db)
  const created = await service.createProduct({
    name: "FE",
    description: "14K Gold Earrings",
    sku: "fe-14k-earrings-R17020:620:P",
    category: "earrings",
    price: 620,
    images: ["https://example.com/fe.jpg"],
    stockMode: "limited",
    inventoryQty: 2,
  })

  assert.equal(created.success, true)
  assert.equal(created.product.sku, "fe-14k-earrings-R17020:620:P")
  assert.equal(created.product.isActive, true)

  // Verify the orphaned ghost entry was pruned from CatalogMetadataStore
  const meta = await service.getCatalogMetadata()
  assert.equal(meta.products["cmo_old_hard_deleted_fe"], undefined)
  assert.equal(meta.products[created.product.id]?.sku, "fe-14k-earrings-R17020:620:P")
})

test("Active products strictly enforce unique SKUs with clear actionable error", async () => {
  const db = createInMemoryDb()
  const service = createAdminProductService(db)

  await service.createProduct({
    name: "FE",
    description: "14K Gold Earrings",
    sku: "fe-14k-earrings-R17020:620:P",
    category: "earrings",
    price: 620,
    images: ["https://example.com/fe.jpg"],
    stockMode: "limited",
    inventoryQty: 3,
  })

  await assert.rejects(
    () =>
      service.createProduct({
        name: "FE Duplicate",
        description: "Duplicate SKU test",
        sku: "FE-14K-EARRINGS-R17020:620:P", // case-insensitive duplicate
        category: "earrings",
        price: 620,
        images: ["https://example.com/fe2.jpg"],
        stockMode: "limited",
        inventoryQty: 1,
      }),
    (err: any) => {
      assert.match(err.message, /already assigned to active product "FE"/i)
      return true
    }
  )
})

test("Soft delete preserves historical OrderItem references, releases SKU for recreation, and supports safe restore", async () => {
  const db = createInMemoryDb()
  const service = createAdminProductService(db)

  // 1. Create original FE product
  const original = await service.createProduct({
    name: "FE",
    description: "Original 14K Gold Earrings",
    sku: "fe-14k-earrings-R17020:620:P",
    category: "earrings",
    price: 620,
    images: ["https://example.com/fe.jpg"],
    stockMode: "limited",
    inventoryQty: 5,
    isFeatured: true,
  })
  const originalId = original.product.id

  // 2. Attach a completed historical order referencing original FE
  db._state.orderItems.push({
    id: "oi_1",
    orderId: "ord_1",
    productId: originalId,
    name: "FE",
    price: 620,
    quantity: 1,
    order: { id: "ord_1", status: "completed", paymentStatus: "paid" },
  })

  // 3. Soft-delete FE (must NOT hard-delete; must preserve Product & OrderItem.productId)
  const deleted = await service.softDeleteProduct(originalId)
  assert.equal(deleted.success, true)
  assert.equal(isSoftDeletedSlug(deleted.product.slug), true)
  assert.equal(deleted.product.isActive, false)
  assert.equal(deleted.product.isDeleted, true)
  assert.equal(db._state.products.has(originalId), true)
  assert.equal(db._state.orderItems[0].productId, originalId)

  // 4. Recreating a brand new FE with the exact same SKU must succeed!
  const recreated = await service.createProduct({
    name: "FE",
    description: "Recreated 14K Gold Earrings",
    sku: "fe-14k-earrings-R17020:620:P",
    category: "earrings",
    price: 620,
    images: ["https://example.com/fe-new.jpg"],
    stockMode: "limited",
    inventoryQty: 4,
  })
  assert.equal(recreated.success, true)
  assert.equal(recreated.product.sku, "fe-14k-earrings-R17020:620:P")
  assert.equal(recreated.product.isActive, true)

  // 5. Restoring the original FE while recreated FE is active with the same SKU
  //    must restore original FE safely as INACTIVE with a clear conflict warning!
  const restoredWithConflict = await service.restoreProduct(originalId)
  assert.equal(restoredWithConflict.success, true)
  assert.equal(restoredWithConflict.restoredAsInactiveDueToSkuConflict, true)
  assert.equal(restoredWithConflict.product.isActive, false)
  assert.equal(restoredWithConflict.product.isDeleted, false)
  assert.match(restoredWithConflict.skuConflictMessage || "", /restored as Inactive/i)

  // 6. Attempting to activate the restored original FE while SKU still conflicts must be blocked!
  await assert.rejects(
    () => service.setProductStatus(originalId, true),
    (err: any) => {
      assert.match(err.message, /Cannot activate "FE"/i)
      assert.match(err.message, /already assigned to active product/i)
      return true
    }
  )

  // 7. After changing the restored original FE's SKU, activation succeeds!
  const updatedOriginal = await service.updateProduct({
    id: originalId,
    name: "FE Legacy",
    description: "Original 14K Gold Earrings",
    sku: "fe-14k-earrings-R17020:620:P-V2",
    category: "earrings",
    price: 620,
    images: ["https://example.com/fe.jpg"],
    isActive: true,
    stockMode: "limited",
    inventoryQty: 5,
  })
  assert.equal(updatedOriginal.success, true)
  assert.equal(updatedOriginal.product.isActive, true)
})

test("Soft-deleting a product with variants releases variant SKUs and restoring brings back variants cleanly", async () => {
  const db = createInMemoryDb()
  const service = createAdminProductService(db)

  const chain = await service.createProduct({
    name: "Cuban Chain",
    description: "14K Solid Gold Cuban Chain",
    sku: "MG-CUBAN",
    category: "chains",
    images: ["https://example.com/chain.jpg"],
    hasVariants: true,
    variantType: "length",
    variants: [
      { size: '18"', price: 1200, sku: "MG-CUBAN-18", stockMode: "limited", stockQuantity: 2, isActive: true },
      { size: '20"', price: 1400, sku: "MG-CUBAN-20", stockMode: "limited", stockQuantity: 3, isActive: true },
    ],
  })

  // Active variant SKU must block another active product from using MG-CUBAN-18
  await assert.rejects(
    () =>
      service.createProduct({
        name: "Another Chain",
        description: "Test duplicate variant SKU",
        sku: "MG-CUBAN-18",
        category: "chains",
        price: 999,
        images: ["https://example.com/c2.jpg"],
      }),
    (err: any) => {
      assert.match(err.message, /already assigned to active product "Cuban Chain"/i)
      return true
    }
  )

  // Soft-delete Cuban Chain -> preserves ProductVariant rows AND releases MG-CUBAN & MG-CUBAN-18
  await service.softDeleteProduct(chain.product.id)
  const dbVars = await db.productVariant.findMany({ where: { productId: chain.product.id } })
  assert.equal(dbVars.length, 2)

  // Restore Cuban Chain directly (no conflict) -> restored as Active with original slug & both variants!
  const restored = await service.restoreProduct(chain.product.id)
  assert.equal(restored.success, true)
  assert.equal(restored.restoredAsInactiveDueToSkuConflict, false)
  assert.equal(restored.product.isActive, true)
  assert.equal(restored.product.slug, "cuban-chain")
  assert.equal(restored.product.variants.length, 2)
})

test("Active orders block product deletion while completed/cancelled orders allow soft delete", async () => {
  const db = createInMemoryDb()
  const service = createAdminProductService(db)

  const prod = await service.createProduct({
    name: "Protected Ring",
    description: "14K Diamond Ring",
    sku: "RING-1",
    category: "rings",
    price: 950,
    images: ["https://example.com/ring.jpg"],
  })

  db._state.orderItems.push({
    id: "oi_active",
    orderId: "ord_active",
    productId: prod.product.id,
    name: "Protected Ring",
    price: 950,
    quantity: 1,
    order: { id: "ord_active", status: "processing", paymentStatus: "paid" },
  })

  await assert.rejects(
    () => service.softDeleteProduct(prod.product.id),
    /linked to active \(pending or processing\) orders/i
  )
})

test("formatAdminErrorMessage masks Minified React error #441 and Prisma traces while preserving validation messages", () => {
  const fallback = "Unable to save product."
  assert.equal(
    formatAdminErrorMessage("Minified React error #441; visit https://react.dev/errors/441", fallback),
    fallback
  )
  assert.equal(
    formatAdminErrorMessage(
      "An error occurred in the Server Components render. The specific message is omitted in production builds.",
      fallback
    ),
    fallback
  )
  assert.equal(
    formatAdminErrorMessage(
      { code: "P2002", message: "Unique constraint failed on the fields: (`sku`)" },
      fallback
    ),
    "This SKU is already assigned to another active product. Please enter a unique SKU."
  )
  const domainMsg =
    'SKU "fe-14k-earrings-R17020:620:P" is already assigned to active product "FE". Please enter a unique SKU or edit/delete the existing product first.'
  assert.equal(formatAdminErrorMessage(domainMsg, fallback), domainMsg)
})
