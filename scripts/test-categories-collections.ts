import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  RAICES_CONFIG,
  createCategoryService,
  createCollectionService,
  matchIntendedRaicesProduct,
  slugifyCatalogSlug,
} from "../lib/catalog-taxonomy"
import { createAdminProductService } from "../lib/admin-products"

function createMockTaxonomyDb(seed?: {
  categories?: any[]
  collections?: any[]
  collectionProducts?: any[]
  products?: any[]
  mediaAssets?: any[]
  siteSettings?: any[]
}) {
  const categories: any[] = structuredClone(seed?.categories || [])
  const collections: any[] = structuredClone(seed?.collections || [])
  const collectionProducts: any[] = structuredClone(seed?.collectionProducts || [])
  const products: any[] = structuredClone(seed?.products || [])
  const mediaAssets: any[] = structuredClone(seed?.mediaAssets || [])
  const siteSettings: any[] = structuredClone(seed?.siteSettings || [])
  let seq = 100

  const nextId = (prefix: string) => `${prefix}_${seq++}`

  const matchesWhere = (row: any, where?: any): boolean => {
    if (!where) return true
    if (where.NOT && matchesWhere(row, where.NOT)) return false
    for (const [key, cond] of Object.entries(where)) {
      if (key === "NOT") continue
      const val = row[key]
      if (cond && typeof cond === "object" && !Array.isArray(cond)) {
        const c = cond as any
        if (c.in !== undefined && !c.in.includes(val)) return false
        if (c.notIn !== undefined && c.notIn.includes(val)) return false
        if (c.startsWith !== undefined && !String(val || "").startsWith(c.startsWith)) return false
        if (c.equals !== undefined) {
          if (c.mode === "insensitive") {
            if (String(val || "").toLowerCase() !== String(c.equals).toLowerCase()) return false
          } else if (val !== c.equals) {
            return false
          }
        }
        if (c.not !== undefined && val === c.not) return false
      } else if (val !== cond) {
        return false
      }
    }
    return true
  }

  const hydrateCollection = (col: any, include?: any) => {
    const out = structuredClone(col)
    if (include?.products) {
      out.products = collectionProducts
        .filter((cp) => cp.collectionId === col.id)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        .map((cp) => {
          const item = structuredClone(cp)
          if (include.products?.include?.product) {
            const p = products.find((prod) => prod.id === cp.productId)
            item.product = p ? structuredClone(p) : null
          }
          return item
        })
    }
    return out
  }

  const db: any = {
    category: {
      findMany: async ({ where }: any = {}) =>
        categories
          .filter((c) => matchesWhere(c, where))
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map((c) => structuredClone(c)),
      findUnique: async ({ where }: any) => {
        const hit = categories.find((c) =>
          where.id ? c.id === where.id : where.slug ? c.slug === where.slug : false
        )
        return hit ? structuredClone(hit) : null
      },
      create: async ({ data }: any) => {
        const created = {
          id: data.id || nextId("cat"),
          nameEs: null,
          description: null,
          descriptionEs: null,
          image: null,
          isActive: true,
          isFeatured: false,
          sortOrder: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        }
        categories.push(created)
        return structuredClone(created)
      },
      update: async ({ where, data }: any) => {
        const idx = categories.findIndex((c) => c.id === where.id)
        if (idx < 0) throw new Error("Category not found")
        categories[idx] = { ...categories[idx], ...data, updatedAt: new Date() }
        return structuredClone(categories[idx])
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = categories.findIndex((c) => c.slug === where.slug)
        if (idx >= 0) {
          categories[idx] = { ...categories[idx], ...update, updatedAt: new Date() }
          return structuredClone(categories[idx])
        }
        return db.category.create({ data: create })
      },
      delete: async ({ where }: any) => {
        const idx = categories.findIndex((c) => c.id === where.id)
        if (idx < 0) throw new Error("Category not found")
        const [removed] = categories.splice(idx, 1)
        return structuredClone(removed)
      },
    },
    collection: {
      findMany: async ({ where, include }: any = {}) =>
        collections
          .filter((c) => matchesWhere(c, where))
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
          .map((c) => hydrateCollection(c, include)),
      findUnique: async ({ where, include }: any) => {
        const hit = collections.find((c) =>
          where.id ? c.id === where.id : where.slug ? c.slug === where.slug : false
        )
        return hit ? hydrateCollection(hit, include) : null
      },
      create: async ({ data }: any) => {
        const created = {
          id: data.id || nextId("col"),
          nameEs: null,
          subtitle: null,
          subtitleEs: null,
          tagline: null,
          taglineEs: null,
          description: null,
          descriptionEs: null,
          image: null,
          bannerImage: null,
          primaryColor: null,
          isActive: true,
          isFeatured: false,
          isLegacyCategory: false,
          sortOrder: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        }
        collections.push(created)
        return structuredClone(created)
      },
      update: async ({ where, data }: any) => {
        const idx = collections.findIndex((c) => c.id === where.id)
        if (idx < 0) throw new Error("Collection not found")
        collections[idx] = { ...collections[idx], ...data, updatedAt: new Date() }
        return structuredClone(collections[idx])
      },
      delete: async ({ where }: any) => {
        const idx = collections.findIndex((c) => c.id === where.id)
        if (idx < 0) throw new Error("Collection not found")
        const [removed] = collections.splice(idx, 1)
        for (let i = collectionProducts.length - 1; i >= 0; i--) {
          if (collectionProducts[i].collectionId === where.id) {
            collectionProducts.splice(i, 1)
          }
        }
        return structuredClone(removed)
      },
    },
    collectionProduct: {
      findMany: async ({ where, include }: any = {}) => {
        const list = collectionProducts
          .filter((cp) => {
            if (where?.productId) {
              if (typeof where.productId === "string" && cp.productId !== where.productId) {
                return false
              }
              if (where.productId.in && !where.productId.in.includes(cp.productId)) {
                return false
              }
            }
            if (where?.collectionId && cp.collectionId !== where.collectionId) return false
            if (where?.collection) {
              const col = collections.find((c) => c.id === cp.collectionId)
              if (!col || !matchesWhere(col, where.collection)) return false
            }
            return true
          })
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))

        return list.map((cp) => {
          const out = structuredClone(cp)
          if (include?.collection) {
            const col = collections.find((c) => c.id === cp.collectionId)
            out.collection = col ? structuredClone(col) : null
          }
          return out
        })
      },
      count: async ({ where }: any = {}) =>
        collectionProducts.filter((cp) => matchesWhere(cp, where)).length,
      upsert: async ({ where, update, create }: any) => {
        const { collectionId, productId } = where.collectionId_productId
        const idx = collectionProducts.findIndex(
          (cp) => cp.collectionId === collectionId && cp.productId === productId
        )
        if (idx >= 0) {
          collectionProducts[idx] = { ...collectionProducts[idx], ...update }
          return structuredClone(collectionProducts[idx])
        }
        const created = { id: nextId("cp"), ...create }
        collectionProducts.push(created)
        return structuredClone(created)
      },
      deleteMany: async ({ where }: any = {}) => {
        let count = 0
        for (let i = collectionProducts.length - 1; i >= 0; i--) {
          if (matchesWhere(collectionProducts[i], where)) {
            collectionProducts.splice(i, 1)
            count += 1
          }
        }
        return { count }
      },
    },
    product: {
      findMany: async ({ where }: any = {}) =>
        products.filter((p) => matchesWhere(p, where)).map((p) => structuredClone(p)),
      findUnique: async ({ where }: any) => {
        const hit = products.find((p) =>
          where.id ? p.id === where.id : where.slug ? p.slug === where.slug : false
        )
        return hit ? structuredClone(hit) : null
      },
      create: async ({ data }: any) => {
        const created = {
          id: data.id || nextId("prod"),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        }
        products.push(created)
        return structuredClone(created)
      },
      update: async ({ where, data }: any) => {
        const idx = products.findIndex((p) => p.id === where.id)
        if (idx < 0) throw new Error("Product not found")
        products[idx] = { ...products[idx], ...data, updatedAt: new Date() }
        return structuredClone(products[idx])
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0
        for (const p of products) {
          if (matchesWhere(p, where)) {
            Object.assign(p, data)
            count += 1
          }
        }
        return { count }
      },
    },
    productVariant: {
      findMany: async () => [],
      deleteMany: async () => ({ count: 0 }),
    },
    mediaAsset: {
      findMany: async () => structuredClone(mediaAssets),
    },
    siteSettings: {
      findUnique: async ({ where }: any) => {
        const hit = siteSettings.find((s) => s.id === where.id)
        return hit ? structuredClone(hit) : null
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = siteSettings.findIndex((s) => s.id === where.id)
        if (idx >= 0) {
          siteSettings[idx] = { ...siteSettings[idx], ...update }
          return structuredClone(siteSettings[idx])
        }
        const created = { ...create }
        siteSettings.push(created)
        return structuredClone(created)
      },
    },
    _state: { categories, collections, collectionProducts, products, mediaAssets },
  }

  return db
}

test("1. Newly created Admin category appears dynamically in category listing and synchronizes slug changes with products", async () => {
  const db = createMockTaxonomyDb({
    categories: [
      { id: "cat_1", name: "Bracelets", nameEs: "Pulseras", slug: "bracelets", isActive: true, sortOrder: 1 },
    ],
    products: [
      {
        id: "p_1",
        name: "Classic Rope",
        slug: "classic-rope",
        category: "pendants",
        price: 500,
        images: '["https://example.com/1.jpg"]',
        isActive: true,
        inventoryQty: 5,
      },
    ],
  })

  const catService = createCategoryService(db)
  await catService.createCategory({
    name: "Pendants",
    nameEs: "Dijes",
    slug: "pendants",
    description: "Gold pendants",
    descriptionEs: "Dijes de oro",
    isActive: true,
    sortOrder: 2,
  })

  const list = await catService.listCategories({ activeOnly: true })
  assert.ok(list.some((c) => c.slug === "pendants" && c.name === "Pendants" && c.productCount === 1))

  // Updating category slug must synchronize all linked products without breaking them
  const created = list.find((c) => c.slug === "pendants")!
  await catService.updateCategory(created.id, {
    name: "Charms & Pendants",
    nameEs: "Dijes",
    slug: "charms-pendants",
  })

  const updatedProduct = await db.product.findUnique({ where: { id: "p_1" } })
  assert.equal(updatedProduct.category, "charms-pendants")

  // Cannot delete a category that still has assigned products
  await assert.rejects(() => catService.deleteCategory(created.id), /Cannot delete category/)
})

test("2. Product belongs to its traditional Category AND multiple Collections simultaneously without duplicating the Product", async () => {
  const db = createMockTaxonomyDb({
    categories: [
      { id: "cat_bracelets", name: "Bracelets", nameEs: "Pulseras", slug: "bracelets", isActive: true, sortOrder: 1 },
    ],
    collections: [
      { id: "col_raices", name: "RAÍCES", slug: "raices", isActive: true, isFeatured: true, isLegacyCategory: false, sortOrder: 1 },
      { id: "col_summer", name: "Summer Gold", slug: "summer-gold", isActive: true, isFeatured: false, isLegacyCategory: false, sortOrder: 2 },
    ],
  })

  const productService = createAdminProductService(db)
  const collectionService = createCollectionService(db)

  const created = await productService.createProduct({
    name: "Cocora",
    nameEs: "Cocora",
    description: "Emerald-accented 14K gold bracelet",
    category: "bracelets",
    collectionIds: ["col_raices", "col_summer"],
    price: 1200,
    images: ["https://example.com/cocora.jpg"],
    isActive: true,
    stockMode: "limited",
    inventoryQty: 4,
  })

  // Only ONE Product row exists in the DB with its real category & ID
  assert.equal(db._state.products.length, 1)
  assert.equal(created.product.category, "bracelets")
  assert.deepEqual(created.product.collectionIds.sort(), ["col_raices", "col_summer"])

  // Editing the product updates it everywhere while preserving product ID and slug
  const updated = await productService.updateProduct({
    id: created.product.id,
    name: "Cocora Emerald Bracelet",
    description: "Updated description",
    category: "bracelets",
    collectionIds: ["col_raices"],
    price: 1200,
    images: ["https://example.com/cocora.jpg"],
    isActive: true,
    stockMode: "limited",
    inventoryQty: 4,
  })

  assert.equal(updated.product.id, created.product.id)
  assert.equal(updated.product.slug, created.product.slug)
  assert.deepEqual(updated.product.collectionIds, ["col_raices"])

  const raices = await collectionService.getCollectionBySlug("raices", { activeOnly: true })
  const summer = await collectionService.getCollectionBySlug("summer-gold", { activeOnly: true })
  assert.deepEqual(raices?.productIds, [created.product.id])
  assert.deepEqual(summer?.productIds, [])
})

test("3. Configure RAÍCES safely reuses existing record & uploaded images, avoids duplicates, and assigns ONLY existing products without placeholders or price changes", async () => {
  const db = createMockTaxonomyDb({
    collections: [
      {
        id: "legacy_bracelets",
        name: "Bracelets",
        nameEs: "Pulseras",
        slug: "bracelets",
        image: "https://blob.example/bracelets-cover.jpg",
        isActive: true,
        isLegacyCategory: false,
        sortOrder: 1,
      },
      {
        id: "existing_raices_row",
        name: "RAÍCES",
        nameEs: null,
        slug: "raices",
        image: "https://blob.example/admin-uploaded-raices-cover.jpg",
        bannerImage: null,
        isActive: true,
        isFeatured: false,
        isLegacyCategory: false,
        sortOrder: 5,
      },
    ],
    mediaAssets: [
      {
        id: "media_1",
        url: "https://blob.example/raices-banner-16x9.jpg",
        alt: "RAICES 16:9 Banner",
        width: 1920,
        height: 1080,
      },
    ],
    products: [
      { id: "p_cocora", name: "Cocora", slug: "cocora", category: "bracelets", price: 890, images: '["a.jpg"]', isActive: true },
      { id: "p_legado", name: "Legado", slug: "legado", category: "necklaces", price: 1150, images: '["b.jpg"]', isActive: true },
      { id: "p_esencia", name: "Esencia", slug: "esencia", category: "earrings", price: 620, images: '["c.jpg"]', isActive: true },
      { id: "p_fe", name: "Fe", slug: "fe", category: "earrings", price: 480, images: '["d.jpg"]', isActive: true },
      // Notice: "Cumbre" and "Raíz" do NOT exist in DB yet; "Featured Ring" must NOT false-match "Fe"
      { id: "p_unrelated", name: "Featured Diamond Ring", slug: "featured-diamond-ring", category: "rings", price: 4500, images: '["e.jpg"]', isActive: true },
    ],
  })

  const collectionService = createCollectionService(db)
  const report = await collectionService.configureRaicesCollection({ dryRun: false })

  // Reused the existing RAÍCES record in place — zero duplicates, zero deletions
  assert.equal(report.reusedExistingRecord, true)
  assert.equal(report.collectionId, "existing_raices_row")
  assert.equal(report.preservedCoverUrl, "https://blob.example/admin-uploaded-raices-cover.jpg")
  assert.equal(report.bannerImageUrl, "https://blob.example/raices-banner-16x9.jpg")

  // Legacy category row in Collection was preserved (not deleted), marked legacy, and copied to Category
  assert.equal(db._state.collections.length, 2)
  assert.equal(db._state.collections.find((c: any) => c.id === "legacy_bracelets").isLegacyCategory, true)
  assert.ok(db._state.categories.some((c: any) => c.slug === "bracelets" && c.image === "https://blob.example/bracelets-cover.jpg"))

  // Only the 4 existing matching products were assigned; NO placeholder products were created; prices untouched
  assert.equal(db._state.products.length, 5)
  assert.deepEqual(
    report.assignedProducts.map((p) => p.name),
    ["Cocora", "Legado", "Esencia", "Fe"]
  )
  assert.deepEqual(
    report.missingIntendedProducts.map((m) => m.name),
    ["Cumbre", "Raíz"]
  )
  assert.equal(db._state.products.find((p: any) => p.id === "p_cocora").price, 890)
  assert.equal(db._state.products.find((p: any) => p.id === "p_cocora").category, "bracelets")

  // Verify RAÍCES metadata matches specification
  const raices = await collectionService.getCollectionBySlug("raices", { activeOnly: true })
  assert.equal(raices?.name, RAICES_CONFIG.name)
  assert.equal(raices?.subtitle, "The Emerald Drop")
  assert.equal(raices?.tagline, "A piece of home.")
  assert.equal(raices?.primaryColor, "#064E3B")
  assert.equal(raices?.isFeatured, true)
  assert.equal(raices?.isActive, true)
})

test("4. Inactive collections and unpublished products are strictly excluded from public storefront queries", async () => {
  const db = createMockTaxonomyDb({
    collections: [
      { id: "col_active", name: "RAÍCES", slug: "raices", isActive: true, isFeatured: true, isLegacyCategory: false, sortOrder: 1 },
      { id: "col_hidden", name: "Draft Drop", slug: "draft-drop", isActive: false, isFeatured: true, isLegacyCategory: false, sortOrder: 2 },
    ],
    products: [
      { id: "p_live", name: "Cocora", slug: "cocora", category: "bracelets", price: 890, images: '["a.jpg"]', isActive: true },
      { id: "p_draft", name: "Raíz", slug: "raiz", category: "necklaces", price: 990, images: '["b.jpg"]', isActive: false },
    ],
    collectionProducts: [
      { id: "cp_1", collectionId: "col_active", productId: "p_live", sortOrder: 1 },
      { id: "cp_2", collectionId: "col_active", productId: "p_draft", sortOrder: 2 },
      { id: "cp_3", collectionId: "col_hidden", productId: "p_live", sortOrder: 1 },
    ],
  })

  const collectionService = createCollectionService(db)

  const publicCollections = await collectionService.listCollections({ activeOnly: true })
  assert.equal(publicCollections.length, 1)
  assert.equal(publicCollections[0].slug, "raices")
  assert.equal(publicCollections[0].activeProductCount, 1)
  assert.equal(publicCollections[0].productCount, 2)

  // Inactive collection returns null for activeOnly storefront lookup
  const hidden = await collectionService.getCollectionBySlug("draft-drop", { activeOnly: true })
  assert.equal(hidden, null)

  // Product collections map with activeOnly excludes inactive collections
  const map = await collectionService.getProductCollectionsMap(["p_live"], { activeOnly: true })
  assert.deepEqual(
    map["p_live"].map((c) => c.slug),
    ["raices"]
  )
})

test("5. Accent-insensitive slugify and RAÍCES product matcher avoid false positives", () => {
  assert.equal(slugifyCatalogSlug("RAÍCES"), "raices")
  assert.equal(slugifyCatalogSlug("Anillos de Compromiso 18K"), "anillos-de-compromiso-18k")

  assert.equal(matchIntendedRaicesProduct({ name: "Raíz", slug: "raiz" })?.key, "raiz")
  assert.equal(matchIntendedRaicesProduct({ name: "Fe", slug: "fe" })?.key, "fe")
  assert.equal(matchIntendedRaicesProduct({ name: "Aretes Fe 18K", slug: "aretes-fe-18k" })?.key, "fe")
  assert.equal(matchIntendedRaicesProduct({ name: "Featured Chain", slug: "featured-chain" }), null)
  assert.equal(matchIntendedRaicesProduct({ name: "Lifetime Guarantee Pendant", slug: "lifetime" }), null)
})

test("6. Source audit confirms hardcoded category option lists were removed from Admin Product forms", () => {
  const newProductClientSrc = fs.readFileSync(
    path.join(process.cwd(), "app", "(protected-admin)", "admin", "products", "new", "new-product-client.tsx"),
    "utf8"
  )
  const productsClientSrc = fs.readFileSync(
    path.join(process.cwd(), "app", "(protected-admin)", "admin", "products", "products-client.tsx"),
    "utf8"
  )

  assert.equal(newProductClientSrc.includes('<option value="rings">Rings</option>'), false)
  assert.equal(newProductClientSrc.includes("categories.map("), true)
  assert.equal(productsClientSrc.includes("const CATEGORY_OPTIONS = ["), false)
  assert.equal(productsClientSrc.includes("CollectionsMultiSelect"), true)
})
