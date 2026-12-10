import {
  CATALOG_METADATA_SETTINGS_ID,
  DEFAULT_LOW_STOCK_THRESHOLD,
  DELETED_SLUG_PREFIX,
  type CatalogMetadataStore,
  type ProductExtendedMeta,
  type ProductVariantInput,
  type ProductVariantRecord,
  type StockMode,
  type VariantType,
  adjustLimitedStock,
  coerceVariantRecord,
  computeAggregateProductStateFromVariants,
  formatCategoryLabel,
  getAdminStockDisplay,
  getStockMode,
  isSoftDeletedSlug,
  isUnlimitedStock,
  normalizeCategory,
  normalizeInventoryInput,
  normalizeLowStockThreshold,
  normalizeVariantSkusMap,
  normalizeVariantType,
  parseCatalogMetadata,
  parseImagesList,
  parseStringList,
  resolveRealProductSku,
  serializeCatalogMetadata,
  validateAndNormalizeVariants,
} from "@/lib/inventory"
import { createCollectionService } from "@/lib/catalog-taxonomy"
import { normalizeStoneTypeInput } from "@/lib/gemstones"

export interface UpdateProductInput {
  id: string
  name: string
  nameEs?: string | null
  description: string
  descriptionEs?: string | null
  sku?: string | null
  variantSkus?: Record<string, string> | null
  category: string
  collectionIds?: string[]
  price?: number | string | null
  comparePrice?: number | string | null
  images: string[] | string
  material?: string | null
  karat?: string | null
  metalColor?: string | null
  metalType?: string | null
  stoneType?: string | null
  weight?: number | string | null
  length?: number | string | null
  sizes?: string[] | string | null
  lengths?: string[] | string | null
  variations?: string[] | string | null
  isActive?: boolean
  isFeatured?: boolean
  isBestSeller?: boolean
  stockMode?: StockMode | string
  inventoryQty?: number | string | null
  lowStockThreshold?: number | string | null
  hasVariants?: boolean
  variantType?: VariantType | string | null
  variants?: ProductVariantInput[] | string | null
}

export interface CreateProductInput extends Omit<UpdateProductInput, "id"> {
  slug?: string | null
}

export interface VariantInventoryUpdate {
  id: string
  stockMode: StockMode | string
  quantity?: number | string | null
  isActive?: boolean
}

export interface UpdateInventoryInput {
  productId: string
  stockMode?: StockMode | string
  quantity?: number | string | null
  adjustDelta?: number
  lowStockThreshold?: number | string | null
  variantStocks?: VariantInventoryUpdate[]
}

export interface ActiveSkuOwner {
  productId: string
  productName: string
  sku: string
  source: "product" | "variant"
}

function slugifyProductName(raw: string, fallbackId?: string): string {
  const cleaned = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  if (cleaned && !cleaned.startsWith(DELETED_SLUG_PREFIX)) {
    return cleaned
  }
  return fallbackId ? `product-${fallbackId.slice(-6)}` : `product-${Date.now()}`
}

function parseOptionalPositiveFloat(val: number | string | null | undefined, fieldName: string, allowZero = false): number | null {
  if (val === undefined || val === null || String(val).trim() === "") {
    return null
  }
  const cleaned = typeof val === "number" ? val : String(val).trim().replace(/\s*(g|gr|grams|in|inch|inches|")$/i, "")
  const num = typeof cleaned === "number" ? cleaned : Number(cleaned)
  if (!Number.isFinite(num) || (allowZero ? num < 0 : num <= 0)) {
    throw new Error(`${fieldName} must be a valid ${allowZero ? "non-negative" : "positive"} number.`)
  }
  return Math.round(num * 100) / 100
}

export function createAdminProductService(db: any) {
  async function getCatalogMetadata(): Promise<CatalogMetadataStore> {
    try {
      if (!db.siteSettings || typeof db.siteSettings.findUnique !== "function") {
        return { lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD, products: {} }
      }
      const row = await db.siteSettings.findUnique({
        where: { id: CATALOG_METADATA_SETTINGS_ID },
      })
      return parseCatalogMetadata(row?.shippingInfo)
    } catch {
      return { lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD, products: {} }
    }
  }

  async function saveCatalogMetadata(store: CatalogMetadataStore): Promise<void> {
    try {
      if (!db.siteSettings || typeof db.siteSettings.upsert !== "function") {
        return
      }
      const serialized = serializeCatalogMetadata(store)
      await db.siteSettings.upsert({
        where: { id: CATALOG_METADATA_SETTINGS_ID },
        update: { shippingInfo: serialized },
        create: {
          id: CATALOG_METADATA_SETTINGS_ID,
          siteName: "M&G Jewelry Catalog Metadata",
          shippingInfo: serialized,
        },
      })
    } catch (err) {
      console.error("[AdminProductService] Failed to persist extended metadata:", err)
    }
  }

  async function getProductVariants(
    productId: string,
    metaStore?: CatalogMetadataStore
  ): Promise<{
    hasVariants: boolean
    variantType: VariantType
    variants: ProductVariantRecord[]
  }> {
    const store = metaStore || (await getCatalogMetadata())
    const prodMeta: ProductExtendedMeta = store.products[productId] || {}
    const fallbackType = normalizeVariantType(prodMeta.variantType)

    // 1. Try reading from relational ProductVariant table first
    if (db.productVariant && typeof db.productVariant.findMany === "function") {
      try {
        const rows = await db.productVariant.findMany({
          where: { productId },
          orderBy: { sortOrder: "asc" },
        })
        if (Array.isArray(rows) && rows.length > 0) {
          const normalized = rows.map((r: any, idx: number) =>
            coerceVariantRecord(r, idx, fallbackType)
          )
          return {
            hasVariants: true,
            variantType: normalized[0]?.variantType || fallbackType,
            variants: normalized,
          }
        }
      } catch {
        // Fallback to CatalogMetadataStore if table is not yet migrated
      }
    }

    // 2. Fallback to CatalogMetadataStore
    if (prodMeta.hasVariants && Array.isArray(prodMeta.variants) && prodMeta.variants.length > 0) {
      const normalized = prodMeta.variants.map((v, idx) =>
        coerceVariantRecord(v, idx, fallbackType)
      )
      return {
        hasVariants: true,
        variantType: fallbackType,
        variants: normalized,
      }
    }

    return {
      hasVariants: false,
      variantType: fallbackType,
      variants: [],
    }
  }

  async function syncProductVariantsToDb(
    productId: string,
    hasVariants: boolean,
    variantType: VariantType,
    variants: ProductVariantRecord[]
  ): Promise<void> {
    if (!db.productVariant) return
    try {
      if (!hasVariants || variants.length === 0) {
        if (typeof db.productVariant.deleteMany === "function") {
          await db.productVariant.deleteMany({ where: { productId } })
        }
        return
      }

      const incomingIds = variants.map((v) => v.id).filter(Boolean)
      if (typeof db.productVariant.deleteMany === "function") {
        await db.productVariant.deleteMany({
          where: {
            productId,
            id: { notIn: incomingIds },
          },
        })
      }

      for (let i = 0; i < variants.length; i++) {
        const v = variants[i]
        const dataPayload = {
          productId,
          size: v.size,
          variantType: v.variantType || variantType,
          price: v.price,
          comparePrice: v.comparePrice ?? null,
          weight: v.weight ?? null,
          sku: v.sku || null,
          inventoryQty: v.inventoryQty,
          isActive: Boolean(v.isActive),
          sortOrder: i,
        }

        if (typeof db.productVariant.upsert === "function") {
          await db.productVariant.upsert({
            where: { id: v.id },
            update: dataPayload,
            create: { id: v.id, ...dataPayload },
          })
        } else if (typeof db.productVariant.create === "function") {
          await db.productVariant.create({
            data: { id: v.id, ...dataPayload },
          })
        }
      }
    } catch (err) {
      console.warn("[AdminProductService] ProductVariant table sync fallback:", err)
    }
  }

  function pruneOrphanedMetadata(
    metaStore: CatalogMetadataStore,
    existingProductIds: Set<string> | null
  ): boolean {
    if (!existingProductIds || !metaStore?.products) return false
    let pruned = false
    for (const prodId of Object.keys(metaStore.products)) {
      if (!existingProductIds.has(prodId)) {
        delete metaStore.products[prodId]
        pruned = true
      }
    }
    return pruned
  }

  async function collectActiveSkus(
    excludeProductId: string | null,
    metaStore: CatalogMetadataStore
  ): Promise<{
    skuSet: Set<string>
    skuOwners: Map<string, ActiveSkuOwner>
    existingProductIds: Set<string> | null
  }> {
    const skuSet = new Set<string>()
    const skuOwners = new Map<string, ActiveSkuOwner>()
    let existingProductIds: Set<string> | null = null
    let activeProductsById: Map<string, { id: string; name: string; slug: string }> | null = null

    if (db.product && typeof db.product.findMany === "function") {
      try {
        const rows = await db.product.findMany({
          select: { id: true, name: true, slug: true, isActive: true },
        })
        if (Array.isArray(rows)) {
          existingProductIds = new Set<string>()
          activeProductsById = new Map<string, { id: string; name: string; slug: string }>()
          for (const row of rows) {
            if (!row?.id) continue
            existingProductIds.add(row.id)
            if (Boolean(row.isActive) && !isSoftDeletedSlug(row.slug)) {
              activeProductsById.set(row.id, {
                id: row.id,
                name: String(row.name || row.slug || "Another product"),
                slug: String(row.slug || ""),
              })
            }
          }
        }
      } catch {
        existingProductIds = null
        activeProductsById = null
      }
    }

    const recordSku = (
      rawSku: string | null | undefined,
      owner: { productId: string; productName: string; slug?: string; source: "product" | "variant" }
    ) => {
      const resolved = resolveRealProductSku(rawSku, owner.slug)
      if (!resolved) return
      const key = resolved.toLowerCase()
      skuSet.add(key)
      if (!skuOwners.has(key)) {
        skuOwners.set(key, {
          productId: owner.productId,
          productName: owner.productName,
          sku: resolved,
          source: owner.source,
        })
      }
    }

    const productIdsWithDbVariants = new Set<string>()
    if (db.productVariant && typeof db.productVariant.findMany === "function") {
      try {
        const dbVars = await db.productVariant.findMany({
          where: excludeProductId ? { productId: { not: excludeProductId } } : undefined,
        })
        if (Array.isArray(dbVars)) {
          for (const v of dbVars) {
            if (!v?.productId) continue
            if (excludeProductId && v.productId === excludeProductId) continue
            if (activeProductsById !== null && !activeProductsById.has(v.productId)) {
              // Exclude variants of soft-deleted, inactive, or nonexistent products
              continue
            }
            productIdsWithDbVariants.add(v.productId)
            const activeProd = activeProductsById?.get(v.productId)
            if (v?.sku && String(v.sku).trim()) {
              recordSku(String(v.sku), {
                productId: v.productId,
                productName: activeProd?.name || "Another product",
                slug: activeProd?.slug,
                source: "variant",
              })
            }
          }
        }
      } catch {
        // Ignore if table not migrated yet
      }
    }

    for (const [prodId, meta] of Object.entries(metaStore.products || {})) {
      if (excludeProductId && prodId === excludeProductId) continue
      if (meta?.deletedAt) continue

      if (activeProductsById !== null && !activeProductsById.has(prodId)) {
        // Ignore orphaned metadata entries (hard-deleted products), soft-deleted products, and inactive products
        continue
      }

      const activeProd = activeProductsById?.get(prodId)
      const productName = activeProd?.name || "Another product"

      if (meta?.sku && meta.sku.trim()) {
        recordSku(meta.sku, {
          productId: prodId,
          productName,
          slug: activeProd?.slug,
          source: "product",
        })
      }

      if (!productIdsWithDbVariants.has(prodId)) {
        if (meta?.variantSkus && typeof meta.variantSkus === "object") {
          for (const vSku of Object.values(meta.variantSkus)) {
            if (vSku && String(vSku).trim()) {
              recordSku(String(vSku), {
                productId: prodId,
                productName,
                slug: activeProd?.slug,
                source: "variant",
              })
            }
          }
        }
        if (meta?.hasVariants && Array.isArray(meta?.variants)) {
          for (const v of meta.variants) {
            if (v?.sku && String(v.sku).trim()) {
              recordSku(String(v.sku), {
                productId: prodId,
                productName,
                slug: activeProd?.slug,
                source: "variant",
              })
            }
          }
        }
      }
    }

    return { skuSet, skuOwners, existingProductIds }
  }

  async function collectProductOwnSkus(
    productId: string,
    slug: string | null | undefined,
    metaStore: CatalogMetadataStore
  ): Promise<string[]> {
    const owned: string[] = []
    const seen = new Set<string>()
    const add = (raw?: string | null) => {
      const resolved = resolveRealProductSku(raw, slug)
      if (!resolved) return
      const key = resolved.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        owned.push(resolved)
      }
    }

    const prodMeta = metaStore.products[productId] || {}
    add(prodMeta.sku)

    const { hasVariants, variants } = await getProductVariants(productId, metaStore)
    if (hasVariants && variants.length > 0) {
      for (const v of variants) {
        add(v.sku)
      }
    } else if (prodMeta.variantSkus && typeof prodMeta.variantSkus === "object") {
      for (const vSku of Object.values(prodMeta.variantSkus)) {
        add(vSku)
      }
    }

    return owned
  }

  async function formatProductForAdmin(
    p: any,
    metaStore?: CatalogMetadataStore,
    collectionsMap?: Record<
      string,
      Array<{
        id: string
        name: string
        nameEs: string
        slug: string
        primaryColor: string | null
        isActive: boolean
      }>
    >
  ) {
    const store = metaStore || (await getCatalogMetadata())
    const prodMeta: ProductExtendedMeta = store.products[p.id] || {}
    const imagesList = parseImagesList(p.images)
    const sizesList = parseStringList(p.sizes)
    const lengthsList = parseStringList(prodMeta.lengths)
    const variationsList = parseStringList(prodMeta.variations)
    const threshold = normalizeLowStockThreshold(
      prodMeta.lowStockThreshold ?? store.lowStockThreshold
    )

    const { hasVariants, variantType, variants } = await getProductVariants(p.id, store)

    let productCollections = collectionsMap ? collectionsMap[p.id] || [] : undefined
    if (productCollections === undefined) {
      const colService = createCollectionService(db)
      const fetchedMap = await colService.getProductCollectionsMap([p.id])
      productCollections = fetchedMap[p.id] || []
    }

    let effectiveStock = p.inventoryQty
    let effectivePrice = p.price
    let effectiveComparePrice = p.comparePrice ?? null
    let effectiveWeight = p.weight ?? null

    if (hasVariants && variants.length > 0) {
      const agg = computeAggregateProductStateFromVariants(variants)
      effectiveStock = agg.inventoryQty
      effectivePrice = agg.price
      effectiveComparePrice = agg.comparePrice
      effectiveWeight = agg.weight ?? p.weight ?? null
    }

    const stockDisplay = getAdminStockDisplay(effectiveStock, threshold)
    const realSku = resolveRealProductSku(prodMeta.sku, p.slug)
    const variantSkus = normalizeVariantSkusMap(prodMeta.variantSkus, p.slug)
    const deleted = isSoftDeletedSlug(p.slug)

    return {
      id: p.id,
      name: p.name,
      nameEs: p.nameEs || "",
      slug: p.slug,
      sku: realSku || "",
      variantSkus,
      description: p.description || "",
      descriptionEs: p.descriptionEs || "",
      category: normalizeCategory(p.category),
      categoryLabel: formatCategoryLabel(p.category),
      collectionIds: productCollections.map((c) => c.id),
      collections: productCollections,
      price: effectivePrice,
      comparePrice: effectiveComparePrice,
      currency: p.currency || "USD",
      metalType: p.metalType || "Yellow Gold",
      metalColor: prodMeta.metalColor || p.metalType || "Yellow Gold",
      karat: p.karat || "",
      material: prodMeta.material || p.karat || "",
      stoneType: p.stoneType || "none",
      weight: effectiveWeight,
      length: p.length ?? null,
      sizes: sizesList,
      lengths: lengthsList,
      variations: variationsList,
      hasVariants,
      variantType,
      variants,
      images: imagesList,
      image: imagesList[0] || "/placeholder.svg",
      isActive: deleted ? false : Boolean(p.isActive),
      isDeleted: deleted,
      deletedAt: deleted ? prodMeta.deletedAt || (p.updatedAt ? new Date(p.updatedAt).toISOString() : null) : null,
      originalSlug: prodMeta.deletedOriginalSlug || null,
      isFeatured: Boolean(p.isFeatured),
      isBestSeller: Boolean(p.isBestSeller),
      status: deleted ? "Deleted" : p.isActive ? "Active" : "Inactive",
      stock: effectiveStock,
      stockMode: getStockMode(effectiveStock),
      isUnlimited: isUnlimitedStock(effectiveStock),
      stockDisplay,
      lowStockThreshold: threshold,
    }
  }

  async function createProduct(input: CreateProductInput) {
    const name = String(input.name || "").trim()
    if (!name) {
      throw new Error("Product name is required.")
    }

    const description = String(input.description || "").trim()
    if (!description) {
      throw new Error("Product description is required.")
    }

    const category = normalizeCategory(input.category)
    const imagesList = parseImagesList(
      Array.isArray(input.images) ? JSON.stringify(input.images) : input.images
    )
    if (imagesList.length === 0) {
      throw new Error("At least one product image is required.")
    }

    const rawBaseSlug =
      (input.slug ? String(input.slug).trim() : "") || slugifyProductName(name)
    const baseSlug = isSoftDeletedSlug(rawBaseSlug) ? slugifyProductName(name) : rawBaseSlug

    const existingSlug =
      db.product && typeof db.product.findUnique === "function"
        ? await db.product.findUnique({ where: { slug: baseSlug } })
        : null
    const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug

    const isActive = input.isActive !== undefined ? Boolean(input.isActive) : true
    const isFeatured = Boolean(input.isFeatured)
    const isBestSeller = Boolean(input.isBestSeller)

    const metaStore = await getCatalogMetadata()
    const activeSkus = await collectActiveSkus(null, metaStore)

    const hasVariants = Boolean(input.hasVariants)
    const variantType = normalizeVariantType(input.variantType)
    let normalizedVariants: ProductVariantRecord[] = []
    let price: number
    let comparePrice: number | null = null
    let weight: number | null = null
    let length = parseOptionalPositiveFloat(input.length, "Product length", false)
    let inventoryQty: number
    let sizesList: string[] = []
    let variantSkusMap: Record<string, string> = {}

    if (hasVariants) {
      normalizedVariants = validateAndNormalizeVariants(input.variants, variantType, {
        slug: finalSlug,
        existingExternalSkus: isActive ? activeSkus.skuSet : undefined,
        existingExternalSkuOwners: isActive ? activeSkus.skuOwners : undefined,
      })
      const agg = computeAggregateProductStateFromVariants(normalizedVariants)
      price = agg.price
      comparePrice = agg.comparePrice
      weight = agg.weight
      inventoryQty = agg.inventoryQty
      sizesList = agg.sizes
      variantSkusMap = agg.variantSkus
    } else {
      const parsedPrice = parseOptionalPositiveFloat(input.price, "Selling price", false)
      if (parsedPrice === null || parsedPrice <= 0) {
        throw new Error("Selling price must be greater than $0.00 USD.")
      }
      price = parsedPrice
      comparePrice = parseOptionalPositiveFloat(input.comparePrice, "Compare price", true)
      weight = parseOptionalPositiveFloat(input.weight, "Product weight", false)
      inventoryQty = normalizeInventoryInput(input.stockMode || "limited", input.inventoryQty ?? 1)
      sizesList = parseStringList(input.sizes)
      variantSkusMap = normalizeVariantSkusMap(input.variantSkus, finalSlug)
      if (isActive) {
        for (const [optLabel, vSku] of Object.entries(variantSkusMap)) {
          const owner = activeSkus.skuOwners.get(vSku.toLowerCase())
          if (owner) {
            throw new Error(
              `Variant SKU "${vSku}" (${optLabel}) is already assigned to active product "${owner.productName}". Please enter a unique SKU or update the existing product.`
            )
          }
        }
      }
    }

    const materialStr = String(input.material ?? input.karat ?? "").trim()
    const metalColorStr = String(
      input.metalColor ?? input.metalType ?? "Yellow Gold"
    ).trim()
    const stoneTypeStr = normalizeStoneTypeInput(input.stoneType)

    const cleanSku = resolveRealProductSku(input.sku, finalSlug) || undefined
    if (isActive && cleanSku && activeSkus.skuSet.has(cleanSku.toLowerCase())) {
      const owner = activeSkus.skuOwners.get(cleanSku.toLowerCase())
      if (owner?.productName) {
        throw new Error(
          `SKU "${cleanSku}" is already assigned to active product "${owner.productName}". Please enter a unique SKU or edit/delete the existing product first.`
        )
      }
      throw new Error(`SKU "${cleanSku}" is already assigned to another active product.`)
    }

    const createdProduct = await db.product.create({
      data: {
        name,
        nameEs: input.nameEs ? String(input.nameEs).trim() || null : null,
        slug: finalSlug,
        description,
        descriptionEs: input.descriptionEs ? String(input.descriptionEs).trim() || null : null,
        price,
        comparePrice,
        metalType: metalColorStr || "Yellow Gold",
        karat: materialStr || null,
        stoneType: stoneTypeStr,
        category,
        images: JSON.stringify(imagesList),
        isActive,
        isFeatured,
        isBestSeller,
        inventoryQty,
        weight,
        length,
        sizes: sizesList.length > 0 ? JSON.stringify(sizesList) : null,
      },
    })

    const variantsWithProdId = normalizedVariants.map((v) => ({
      ...v,
      productId: createdProduct.id,
    }))

    await syncProductVariantsToDb(createdProduct.id, hasVariants, variantType, variantsWithProdId)

    if (Array.isArray(input.collectionIds)) {
      const colService = createCollectionService(db)
      await colService.syncProductCollections(createdProduct.id, input.collectionIds)
    }

    pruneOrphanedMetadata(metaStore, activeSkus.existingProductIds)
    metaStore.products[createdProduct.id] = {
      sku: cleanSku,
      variantSkus: Object.keys(variantSkusMap).length > 0 ? variantSkusMap : undefined,
      material: materialStr || undefined,
      metalColor: metalColorStr || undefined,
      lengths: parseStringList(input.lengths),
      variations: parseStringList(input.variations),
      hasVariants,
      variantType: hasVariants ? variantType : undefined,
      variants: hasVariants ? variantsWithProdId : undefined,
    }
    await saveCatalogMetadata(metaStore)

    const formatted = await formatProductForAdmin(createdProduct, metaStore)
    return {
      success: true,
      product: formatted,
    }
  }

  async function updateProduct(input: UpdateProductInput) {
    if (!input.id) {
      throw new Error("Product ID is required.")
    }

    const existing = await db.product.findUnique({
      where: { id: input.id },
    })

    if (!existing) {
      throw new Error("Product not found.")
    }

    if (isSoftDeletedSlug(existing.slug)) {
      throw new Error("This product is currently deleted. Restore it from the Deleted tab before editing.")
    }

    const name = String(input.name || "").trim()
    if (!name) {
      throw new Error("Product name is required.")
    }

    const description = String(input.description || "").trim()
    if (!description) {
      throw new Error("Product description is required.")
    }

    const category = normalizeCategory(input.category || existing.category)

    const imagesList = parseImagesList(
      Array.isArray(input.images) ? JSON.stringify(input.images) : input.images
    )
    if (imagesList.length === 0) {
      throw new Error("At least one product image is required.")
    }

    const isActive =
      input.isActive !== undefined ? Boolean(input.isActive) : Boolean(existing.isActive)
    const isFeatured =
      input.isFeatured !== undefined ? Boolean(input.isFeatured) : Boolean(existing.isFeatured)
    const isBestSeller =
      input.isBestSeller !== undefined
        ? Boolean(input.isBestSeller)
        : Boolean(existing.isBestSeller)

    const metaStore = await getCatalogMetadata()
    const currentMeta = metaStore.products[existing.id] || {}
    const activeSkus = await collectActiveSkus(existing.id, metaStore)

    const hasVariants =
      input.hasVariants !== undefined
        ? Boolean(input.hasVariants)
        : Boolean(currentMeta.hasVariants && input.variants !== undefined)

    const variantType = normalizeVariantType(input.variantType ?? currentMeta.variantType)
    const length = parseOptionalPositiveFloat(input.length, "Product length", false)
    const lengthsList = parseStringList(input.lengths)
    const variationsList = parseStringList(input.variations)

    let normalizedVariants: ProductVariantRecord[] = []
    let price: number
    let comparePrice: number | null = null
    let weight: number | null = null
    let inventoryQty: number
    let sizesList: string[] = []
    let cleanVariantSkus: Record<string, string> = {}

    if (hasVariants) {
      const variantsToValidate =
        input.variants !== undefined ? input.variants : currentMeta.variants || []
      normalizedVariants = validateAndNormalizeVariants(variantsToValidate, variantType, {
        slug: existing.slug,
        existingExternalSkus: isActive ? activeSkus.skuSet : undefined,
        existingExternalSkuOwners: isActive ? activeSkus.skuOwners : undefined,
      }).map((v) => ({
        ...v,
        productId: existing.id,
      }))

      const agg = computeAggregateProductStateFromVariants(normalizedVariants)
      price = agg.price
      comparePrice = agg.comparePrice
      weight = agg.weight
      inventoryQty = agg.inventoryQty
      sizesList = agg.sizes
      cleanVariantSkus = agg.variantSkus
    } else {
      const parsedPrice = parseOptionalPositiveFloat(input.price, "Selling price", false)
      if (parsedPrice === null || parsedPrice <= 0) {
        throw new Error("Selling price must be greater than $0.00 USD.")
      }
      price = parsedPrice
      comparePrice = parseOptionalPositiveFloat(input.comparePrice, "Compare price", true)
      weight = parseOptionalPositiveFloat(input.weight, "Product weight", false)
      inventoryQty = normalizeInventoryInput(input.stockMode || "limited", input.inventoryQty)
      sizesList = parseStringList(input.sizes)
      const rawVariantSkus =
        input.variantSkus !== undefined ? input.variantSkus : currentMeta.variantSkus
      cleanVariantSkus = normalizeVariantSkusMap(rawVariantSkus, existing.slug)
      if (isActive) {
        for (const [optLabel, vSku] of Object.entries(cleanVariantSkus)) {
          const owner = activeSkus.skuOwners.get(vSku.toLowerCase())
          if (owner) {
            throw new Error(
              `Variant SKU "${vSku}" (${optLabel}) is already assigned to active product "${owner.productName}". Please enter a unique SKU or update the existing product.`
            )
          }
        }
      }
    }

    const materialStr = String(input.material ?? input.karat ?? existing.karat ?? "").trim()
    const metalColorStr = String(
      input.metalColor ?? input.metalType ?? existing.metalType ?? "Yellow Gold"
    ).trim()
    const stoneTypeStr =
      input.stoneType !== undefined
        ? normalizeStoneTypeInput(input.stoneType)
        : normalizeStoneTypeInput(existing.stoneType)

    const rawSku = input.sku !== undefined ? input.sku : currentMeta.sku
    const cleanSku = resolveRealProductSku(rawSku, existing.slug) || undefined
    if (isActive && cleanSku && activeSkus.skuSet.has(cleanSku.toLowerCase())) {
      const owner = activeSkus.skuOwners.get(cleanSku.toLowerCase())
      if (owner?.productName) {
        throw new Error(
          `SKU "${cleanSku}" is already assigned to active product "${owner.productName}". Please enter a unique SKU or edit/delete the existing product first.`
        )
      }
      throw new Error(`SKU "${cleanSku}" is already assigned to another active product.`)
    }

    // Update the existing product record in the database while strictly preserving id and slug (URL)
    const updatedProduct = await db.product.update({
      where: { id: existing.id },
      data: {
        name,
        nameEs: input.nameEs !== undefined ? (String(input.nameEs || "").trim() || null) : existing.nameEs,
        description,
        descriptionEs:
          input.descriptionEs !== undefined
            ? (String(input.descriptionEs || "").trim() || null)
            : existing.descriptionEs,
        price,
        comparePrice,
        category,
        metalType: metalColorStr || "Yellow Gold",
        karat: materialStr || null,
        stoneType: stoneTypeStr,
        images: JSON.stringify(imagesList),
        weight,
        length,
        sizes: sizesList.length > 0 ? JSON.stringify(sizesList) : null,
        isActive,
        isFeatured,
        isBestSeller,
        inventoryQty,
      },
    })

    await syncProductVariantsToDb(existing.id, hasVariants, variantType, normalizedVariants)

    if (input.collectionIds !== undefined) {
      const colService = createCollectionService(db)
      await colService.syncProductCollections(existing.id, input.collectionIds || [])
    }

    const updatedMeta: ProductExtendedMeta = {
      ...currentMeta,
      sku: cleanSku,
      variantSkus: Object.keys(cleanVariantSkus).length > 0 ? cleanVariantSkus : undefined,
      material: materialStr || undefined,
      metalColor: metalColorStr || undefined,
      lengths: lengthsList,
      variations: variationsList,
      hasVariants,
      variantType: hasVariants ? variantType : undefined,
      variants: hasVariants ? normalizedVariants : undefined,
    }

    if (
      input.lowStockThreshold !== undefined &&
      input.lowStockThreshold !== null &&
      String(input.lowStockThreshold).trim() !== ""
    ) {
      updatedMeta.lowStockThreshold = normalizeLowStockThreshold(input.lowStockThreshold)
      metaStore.lowStockThreshold = updatedMeta.lowStockThreshold
    }

    pruneOrphanedMetadata(metaStore, activeSkus.existingProductIds)
    metaStore.products[existing.id] = updatedMeta
    await saveCatalogMetadata(metaStore)

    const formatted = await formatProductForAdmin(updatedProduct, metaStore)
    return {
      success: true,
      product: formatted,
      previousCategory: existing.category,
    }
  }

  async function updateInventory(input: UpdateInventoryInput) {
    if (!input.productId) {
      throw new Error("Product ID is required.")
    }

    const existing = await db.product.findUnique({
      where: { id: input.productId },
    })

    if (!existing) {
      throw new Error("Product not found.")
    }

    const metaStore = await getCatalogMetadata()
    const currentVariantState = await getProductVariants(existing.id, metaStore)

    let finalInventoryQty: number

    // If product has variants and variantStocks were provided, update each variant's stock independently
    if (
      currentVariantState.hasVariants &&
      Array.isArray(input.variantStocks) &&
      input.variantStocks.length > 0
    ) {
      const updateMap = new Map(input.variantStocks.map((vs) => [vs.id, vs]))
      const updatedVariants = currentVariantState.variants.map((v) => {
        const match = updateMap.get(v.id)
        if (!match) return v
        const nextQty = normalizeInventoryInput(match.stockMode, match.quantity)
        const nextUnlim = isUnlimitedStock(nextQty)
        return {
          ...v,
          inventoryQty: nextQty,
          stockMode: nextUnlim ? ("unlimited" as const) : ("limited" as const),
          isUnlimited: nextUnlim,
          isActive: match.isActive !== undefined ? Boolean(match.isActive) : v.isActive,
        }
      })

      const agg = computeAggregateProductStateFromVariants(updatedVariants)
      finalInventoryQty = agg.inventoryQty

      await syncProductVariantsToDb(
        existing.id,
        true,
        currentVariantState.variantType,
        updatedVariants
      )

      metaStore.products[existing.id] = {
        ...(metaStore.products[existing.id] || {}),
        hasVariants: true,
        variantType: currentVariantState.variantType,
        variants: updatedVariants,
      }
    } else {
      const mode = String(input.stockMode || "limited").toLowerCase().trim() as StockMode
      if (mode === "unlimited") {
        finalInventoryQty = normalizeInventoryInput("unlimited")
      } else if (input.adjustDelta !== undefined && input.quantity === undefined) {
        finalInventoryQty = adjustLimitedStock(existing.inventoryQty, input.adjustDelta)
      } else {
        finalInventoryQty = normalizeInventoryInput("limited", input.quantity)
      }
    }

    const updatedProduct = await db.product.update({
      where: { id: existing.id },
      data: {
        inventoryQty: finalInventoryQty,
      },
    })

    if (
      input.lowStockThreshold !== undefined &&
      input.lowStockThreshold !== null &&
      String(input.lowStockThreshold).trim() !== ""
    ) {
      const normalizedThreshold = normalizeLowStockThreshold(input.lowStockThreshold)
      metaStore.lowStockThreshold = normalizedThreshold
      metaStore.products[existing.id] = {
        ...(metaStore.products[existing.id] || {}),
        lowStockThreshold: normalizedThreshold,
      }
    }

    await saveCatalogMetadata(metaStore)

    const formatted = await formatProductForAdmin(updatedProduct, metaStore)
    return {
      success: true,
      product: formatted,
    }
  }

  async function setProductStatus(productId: string, isActive: boolean) {
    if (!productId) {
      throw new Error("Product ID is required.")
    }

    const existing = await db.product.findUnique({
      where: { id: productId },
    })

    if (!existing) {
      throw new Error("Product not found.")
    }

    if (isSoftDeletedSlug(existing.slug)) {
      throw new Error("This product is deleted. Use Restore in the Deleted tab to bring it back to the catalog.")
    }

    const metaStore = await getCatalogMetadata()

    if (isActive) {
      const activeSkus = await collectActiveSkus(existing.id, metaStore)
      const ownSkus = await collectProductOwnSkus(existing.id, existing.slug, metaStore)
      for (const ownSku of ownSkus) {
        const owner = activeSkus.skuOwners.get(ownSku.toLowerCase())
        if (owner) {
          throw new Error(
            `Cannot activate "${existing.name}": SKU "${ownSku}" is already assigned to active product "${owner.productName}". Edit this product's SKU before activating.`
          )
        }
      }
    }

    const updatedProduct = await db.product.update({
      where: { id: existing.id },
      data: { isActive: Boolean(isActive) },
    })

    const formatted = await formatProductForAdmin(updatedProduct, metaStore)
    return {
      success: true,
      product: formatted,
    }
  }

  async function softDeleteProduct(productId: string) {
    if (!productId) {
      throw new Error("Product ID is required.")
    }

    const existing = await db.product.findUnique({
      where: { id: productId },
    })

    if (!existing) {
      throw new Error("Product not found.")
    }

    const metaStore = await getCatalogMetadata()
    if (isSoftDeletedSlug(existing.slug)) {
      const formatted = await formatProductForAdmin(existing, metaStore)
      return {
        success: true,
        product: formatted,
        previousSlug: existing.slug,
        category: existing.category,
        alreadyDeleted: true,
      }
    }

    if (db.orderItem && typeof db.orderItem.findMany === "function") {
      const linkedItems = await db.orderItem.findMany({
        where: { productId: existing.id },
        include: { order: true },
      })

      const hasActiveOrders = Array.isArray(linkedItems)
        ? linkedItems.some((item: any) => {
            if (!item?.order) return false
            const s = String(item.order.status || "").toLowerCase()
            return s !== "completed" && s !== "cancelled" && s !== "delivered" && s !== "refunded"
          })
        : false

      if (hasActiveOrders) {
        throw new Error(
          "Cannot delete product: It is linked to active (pending or processing) orders."
        )
      }
    }

    const activeSkus = await collectActiveSkus(existing.id, metaStore)
    const deletedSlug = `${DELETED_SLUG_PREFIX}${existing.id}-${Date.now()}`
    const deletedAt = new Date().toISOString()

    // Always soft-delete to strictly preserve Product.id, OrderItem references,
    // historical orders, payment records, and ProductVariant history while releasing SKUs.
    const deletedProduct = await db.product.update({
      where: { id: existing.id },
      data: {
        isActive: false,
        isFeatured: false,
        isBestSeller: false,
        slug: deletedSlug,
      },
    })

    const currentMeta = metaStore.products[existing.id] || {}
    pruneOrphanedMetadata(metaStore, activeSkus.existingProductIds)
    metaStore.products[existing.id] = {
      ...currentMeta,
      deletedAt,
      deletedOriginalSlug: currentMeta.deletedOriginalSlug || existing.slug,
      deletedPreviousFeatured: Boolean(existing.isFeatured),
      deletedPreviousBestSeller: Boolean(existing.isBestSeller),
    }
    await saveCatalogMetadata(metaStore)

    const formatted = await formatProductForAdmin(deletedProduct, metaStore)
    return {
      success: true,
      product: formatted,
      previousSlug: existing.slug,
      category: existing.category,
      alreadyDeleted: false,
    }
  }

  async function restoreProduct(productId: string) {
    if (!productId) {
      throw new Error("Product ID is required.")
    }

    const existing = await db.product.findUnique({
      where: { id: productId },
    })

    if (!existing) {
      throw new Error("Product not found.")
    }

    const metaStore = await getCatalogMetadata()
    if (!isSoftDeletedSlug(existing.slug)) {
      const formatted = await formatProductForAdmin(existing, metaStore)
      return {
        success: true,
        product: formatted,
        alreadyActive: true,
        restoredAsInactiveDueToSkuConflict: false,
        skuConflictMessage: null as string | null,
      }
    }

    const currentMeta = metaStore.products[existing.id] || {}
    const preferredSlug =
      currentMeta.deletedOriginalSlug && !isSoftDeletedSlug(currentMeta.deletedOriginalSlug)
        ? currentMeta.deletedOriginalSlug
        : slugifyProductName(existing.name, existing.id)

    let restoredSlug = preferredSlug
    if (db.product && typeof db.product.findUnique === "function") {
      const slugMatch = await db.product.findUnique({ where: { slug: preferredSlug } })
      if (slugMatch && slugMatch.id !== existing.id) {
        restoredSlug = `${preferredSlug}-${Date.now().toString().slice(-4)}`
      }
    }

    const activeSkus = await collectActiveSkus(existing.id, metaStore)
    const ownSkus = await collectProductOwnSkus(existing.id, restoredSlug, metaStore)

    let conflict: { sku: string; owner: ActiveSkuOwner } | null = null
    for (const ownSku of ownSkus) {
      const owner = activeSkus.skuOwners.get(ownSku.toLowerCase())
      if (owner) {
        conflict = { sku: ownSku, owner }
        break
      }
    }

    const restoredActive = !conflict
    const skuConflictMessage = conflict
      ? `"${existing.name}" was restored as Inactive because SKU "${conflict.sku}" is currently assigned to active product "${conflict.owner.productName}". Edit its SKU before activating.`
      : null

    const restoredProduct = await db.product.update({
      where: { id: existing.id },
      data: {
        slug: restoredSlug,
        isActive: restoredActive,
        isFeatured: restoredActive ? Boolean(currentMeta.deletedPreviousFeatured) : false,
        isBestSeller: restoredActive ? Boolean(currentMeta.deletedPreviousBestSeller) : false,
      },
    })

    const nextMeta: ProductExtendedMeta = { ...currentMeta }
    delete nextMeta.deletedAt
    delete nextMeta.deletedOriginalSlug
    delete nextMeta.deletedPreviousFeatured
    delete nextMeta.deletedPreviousBestSeller

    pruneOrphanedMetadata(metaStore, activeSkus.existingProductIds)
    metaStore.products[existing.id] = nextMeta
    await saveCatalogMetadata(metaStore)

    const formatted = await formatProductForAdmin(restoredProduct, metaStore)
    return {
      success: true,
      product: formatted,
      alreadyActive: false,
      restoredAsInactiveDueToSkuConflict: Boolean(conflict),
      skuConflictMessage,
    }
  }

  async function setGlobalLowStockThreshold(threshold: number | string) {
    const normalized = normalizeLowStockThreshold(threshold)
    const metaStore = await getCatalogMetadata()
    metaStore.lowStockThreshold = normalized
    await saveCatalogMetadata(metaStore)
    return {
      success: true,
      lowStockThreshold: normalized,
    }
  }

  return {
    getCatalogMetadata,
    saveCatalogMetadata,
    getProductVariants,
    syncProductVariantsToDb,
    formatProductForAdmin,
    createProduct,
    updateProduct,
    updateInventory,
    setProductStatus,
    softDeleteProduct,
    restoreProduct,
    setGlobalLowStockThreshold,
  }
}
