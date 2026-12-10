import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  STONE_TYPE_PRESETS,
  doesStoneTypeMatchPreset,
  formatGemstoneDisplay,
  getCanonicalStoneFilterKey,
  isNoStoneType,
  normalizeStoneTypeInput,
} from "../lib/gemstones"
import { createAdminProductService } from "../lib/admin-products"

test("formatGemstoneDisplay hides none, empty, and null values", () => {
  assert.equal(formatGemstoneDisplay("none", "en"), null)
  assert.equal(formatGemstoneDisplay("None", "en"), null)
  assert.equal(formatGemstoneDisplay("NONE", "es"), null)
  assert.equal(formatGemstoneDisplay("", "en"), null)
  assert.equal(formatGemstoneDisplay("   ", "es"), null)
  assert.equal(formatGemstoneDisplay(null, "en"), null)
  assert.equal(formatGemstoneDisplay(undefined, "es"), null)
  assert.equal(isNoStoneType("None"), true)
})

test("formatGemstoneDisplay preserves legacy natural and lab diamond compatibility", () => {
  assert.equal(formatGemstoneDisplay("natural", "en"), "Natural Diamond")
  assert.equal(formatGemstoneDisplay("natural", "es"), "Diamante Natural")
  assert.equal(formatGemstoneDisplay("lab", "en"), "Lab-Grown Diamond")
  assert.equal(formatGemstoneDisplay("lab", "es"), "Diamante de Laboratorio")
})

test("formatGemstoneDisplay never appends Diamond/diamante to emeralds, other gemstones, or custom values", () => {
  assert.equal(formatGemstoneDisplay("Natural Emerald", "en"), "Natural Emerald")
  assert.equal(formatGemstoneDisplay("Natural Emerald", "es"), "Esmeralda Natural")
  assert.equal(formatGemstoneDisplay("Lab-Grown Emerald", "en"), "Lab-Grown Emerald")
  assert.equal(formatGemstoneDisplay("Lab-Grown Emerald", "es"), "Esmeralda de Laboratorio")
  assert.equal(formatGemstoneDisplay("Natural Ruby", "en"), "Natural Ruby")
  assert.equal(formatGemstoneDisplay("Natural Ruby", "es"), "Rubí Natural")
  assert.equal(formatGemstoneDisplay("Natural Sapphire", "en"), "Natural Sapphire")
  assert.equal(formatGemstoneDisplay("Natural Sapphire", "es"), "Zafiro Natural")

  // Custom unrecognized gemstone values preserved verbatim without adding Diamond
  assert.equal(formatGemstoneDisplay("Muzo Trapiche Emerald", "en"), "Muzo Trapiche Emerald")
  assert.equal(formatGemstoneDisplay("Muzo Trapiche Emerald", "es"), "Muzo Trapiche Emerald")
})

test("formatGemstoneDisplay supports multiple gemstones in EN and ES", () => {
  assert.equal(formatGemstoneDisplay("Emerald & Diamond", "en"), "Emerald & Diamond")
  assert.equal(formatGemstoneDisplay("Emerald & Diamond", "es"), "Esmeralda y Diamante")
  assert.equal(
    formatGemstoneDisplay("Natural Emerald & Natural Diamond", "en"),
    "Natural Emerald & Natural Diamond"
  )
  assert.equal(
    formatGemstoneDisplay("Natural Emerald & Natural Diamond", "es"),
    "Esmeralda Natural y Diamante Natural"
  )
  assert.equal(
    formatGemstoneDisplay("Ruby, Sapphire & Diamond", "en"),
    "Ruby, Sapphire & Diamond"
  )
  assert.equal(
    formatGemstoneDisplay("Ruby, Sapphire & Diamond", "es"),
    "Rubí, Zafiro y Diamante"
  )
})

test("Filter canonical key groups legacy natural with Natural Diamond and preserves distinct gemstones", () => {
  assert.equal(getCanonicalStoneFilterKey("natural"), "natural diamond")
  assert.equal(getCanonicalStoneFilterKey("Natural Diamond"), "natural diamond")
  assert.equal(getCanonicalStoneFilterKey("lab"), "lab-grown diamond")
  assert.equal(getCanonicalStoneFilterKey("Natural Emerald"), "natural emerald")
  assert.equal(getCanonicalStoneFilterKey("Emerald & Diamond"), "emerald & diamond")
  assert.equal(getCanonicalStoneFilterKey("None"), "none")
})

test("Admin stoneType presets match required suggestions and legacy aliases", () => {
  assert.deepEqual([...STONE_TYPE_PRESETS], [
    "None",
    "Natural Diamond",
    "Lab-Grown Diamond",
    "Natural Emerald",
    "Lab-Grown Emerald",
    "Natural Ruby",
    "Natural Sapphire",
    "Emerald & Diamond",
  ])
  assert.equal(doesStoneTypeMatchPreset("natural", "Natural Diamond"), true)
  assert.equal(doesStoneTypeMatchPreset("lab", "Lab-Grown Diamond"), true)
  assert.equal(doesStoneTypeMatchPreset("Natural Emerald", "Natural Emerald"), true)
  assert.equal(doesStoneTypeMatchPreset("none", "None"), true)
  assert.equal(doesStoneTypeMatchPreset("Custom Birthstone", "Natural Diamond"), false)
})

test("AdminProductService preserves Natural Emerald on unrelated edits and persists custom gemstone values", async () => {
  const products = new Map<string, any>()
  const settings = new Map<string, any>()
  const db: any = {
    product: {
      async findUnique({ where }: any) {
        if (where.id) return products.get(where.id) || null
        if (where.slug) {
          for (const p of products.values()) if (p.slug === where.slug) return p
        }
        return null
      },
      async findMany() {
        return Array.from(products.values())
      },
      async create({ data }: any) {
        const id = `p_${products.size + 1}`
        const row = { id, ...data, createdAt: new Date(), updatedAt: new Date() }
        products.set(id, row)
        return row
      },
      async update({ where, data }: any) {
        const row = { ...products.get(where.id), ...data, updatedAt: new Date() }
        products.set(where.id, row)
        return row
      },
    },
    productVariant: { async findMany() { return [] }, async deleteMany() {} },
    collectionProduct: { async findMany() { return [] } },
    siteSettings: {
      async findUnique({ where }: any) { return settings.get(where.id) || null },
      async upsert({ where, update, create }: any) {
        const next = settings.has(where.id) ? { ...settings.get(where.id), ...update } : create
        settings.set(where.id, next)
        return next
      },
    },
  }

  const service = createAdminProductService(db)

  // Create RAÍZ with Natural Emerald
  const raiz = await service.createProduct({
    name: "RAÍZ",
    description: "14K Gold Natural Emerald Ring",
    category: "rings",
    price: 1200,
    stoneType: "Natural Emerald",
    images: ["https://example.com/raiz.jpg"],
  })
  assert.equal(raiz.product.stoneType, "Natural Emerald")

  // Edit unrelated field (description) without specifying stoneType -> must preserve Natural Emerald
  const updatedUnrelated = await service.updateProduct({
    id: raiz.product.id,
    name: "RAÍZ",
    description: "Updated description for RAÍZ",
    category: "rings",
    price: 1200,
    images: ["https://example.com/raiz.jpg"],
    stockMode: "limited",
    inventoryQty: 2,
  })
  assert.equal(updatedUnrelated.product.stoneType, "Natural Emerald")

  // Save custom combination gemstone
  const updatedCustom = await service.updateProduct({
    id: raiz.product.id,
    name: "RAÍZ",
    description: "Updated description for RAÍZ",
    category: "rings",
    price: 1200,
    stoneType: "Colombian Emerald & Diamond",
    images: ["https://example.com/raiz.jpg"],
    stockMode: "limited",
    inventoryQty: 2,
  })
  assert.equal(updatedCustom.product.stoneType, "Colombian Emerald & Diamond")
  assert.equal(normalizeStoneTypeInput("None"), "none")
})

test("Source audit: storefront components remove unconditional Diamond suffix and Edit Product uses free-text Stone Type", () => {
  const root = path.resolve(__dirname, "..")
  const productCardSrc = fs.readFileSync(
    path.join(root, "components", "product", "product-card.tsx"),
    "utf8"
  )
  const productDetailSrc = fs.readFileSync(
    path.join(root, "app", "(public)", "product", "[slug]", "product-detail.tsx"),
    "utf8"
  )
  const productsClientSrc = fs.readFileSync(
    path.join(root, "app", "(protected-admin)", "admin", "products", "products-client.tsx"),
    "utf8"
  )

  assert.equal(productCardSrc.includes("formatGemstoneDisplay"), true)
  assert.equal(productCardSrc.includes("locale === 'es' ? 'diamante' : 'diamond'"), false)

  assert.equal(productDetailSrc.includes("formatGemstoneDisplay"), true)
  assert.equal(productDetailSrc.includes("{product.stoneType} Diamond"), false)

  assert.equal(productsClientSrc.includes("STONE_TYPE_OPTIONS"), false)
  assert.equal(productsClientSrc.includes("STONE_TYPE_PRESETS"), true)
})
