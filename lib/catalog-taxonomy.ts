/**
 * Dynamic Category & Reusable Collection domain services for M&G Jewelry.
 *
 * Categories (traditional jewelry types like Rings, Necklaces, Earrings, Bracelets, Chains,
 * plus any custom category created in Admin) and Collections (editorial/curated drops like
 * RAÍCES) are strictly independent:
 * - Every Product has its own traditional `category` slug.
 * - Every Product can simultaneously belong to 0, 1, or many Collections via `CollectionProduct`
 *   without duplicating the Product record, SKU, variants, or inventory.
 */

export const RESERVED_CATALOG_SLUGS = new Set([
  "best-sellers",
  "all",
  "new",
  "admin",
  "api",
  "search",
])

export const LEGACY_CATEGORY_SLUGS = new Set([
  "rings",
  "necklaces",
  "earrings",
  "bracelets",
  "chains",
  "diamond-rings",
  "best-sellers",
])

export const DEFAULT_BASELINE_CATEGORIES: Array<{
  slug: string
  name: string
  nameEs: string
  description: string
  descriptionEs: string
  isFeatured: boolean
  sortOrder: number
}> = [
  {
    slug: "chains",
    name: "Chains",
    nameEs: "Cadenas",
    description: "Classic and modern gold chains in various styles.",
    descriptionEs: "Cadenas de oro clásicas y modernas en varios estilos.",
    isFeatured: true,
    sortOrder: 1,
  },
  {
    slug: "bracelets",
    name: "Bracelets",
    nameEs: "Pulseras",
    description: "Elegant bracelets and bangles for every wrist.",
    descriptionEs: "Elegantes pulseras y brazaletes para cada muñeca.",
    isFeatured: true,
    sortOrder: 2,
  },
  {
    slug: "earrings",
    name: "Earrings",
    nameEs: "Aretes",
    description: "From studs to drops, find your perfect sparkle.",
    descriptionEs: "De studs a colgantes, encuentra tu brillo perfecto.",
    isFeatured: true,
    sortOrder: 3,
  },
  {
    slug: "necklaces",
    name: "Necklaces",
    nameEs: "Collares",
    description: "Statement necklaces and delicate pendants.",
    descriptionEs: "Collares statement y colgantes delicados.",
    isFeatured: false,
    sortOrder: 4,
  },
  {
    slug: "rings",
    name: "Rings",
    nameEs: "Anillos",
    description: "Beautiful rings crafted thoughtfully to stand out.",
    descriptionEs: "Hermosos anillos meticulosamente diseñados.",
    isFeatured: false,
    sortOrder: 5,
  },
]

export const RAICES_CONFIG = {
  name: "RAÍCES",
  nameEs: "RAÍCES",
  subtitle: "The Emerald Drop",
  subtitleEs: "The Emerald Drop",
  tagline: "A piece of home.",
  taglineEs: "Un pedacito de casa.",
  slug: "raices",
  primaryColor: "#064E3B", // Deep emerald green
  description:
    "A piece of home. Fine emerald-inspired pieces honoring heritage, identity, and timeless craftsmanship.",
  descriptionEs:
    "Un pedacito de casa. Piezas de alta joyería inspiradas en la esmeralda que honran el origen, la identidad y la artesanía atemporal.",
} as const

export const RAICES_INTENDED_PRODUCTS: ReadonlyArray<{
  key: string
  displayName: string
  expectedCategory: string
  sortOrder: number
}> = [
  { key: "cocora", displayName: "Cocora", expectedCategory: "bracelets", sortOrder: 1 },
  { key: "legado", displayName: "Legado", expectedCategory: "necklaces", sortOrder: 2 },
  { key: "esencia", displayName: "Esencia", expectedCategory: "earrings", sortOrder: 3 },
  { key: "fe", displayName: "Fe", expectedCategory: "earrings", sortOrder: 4 },
  { key: "cumbre", displayName: "Cumbre", expectedCategory: "earrings", sortOrder: 5 },
  { key: "raiz", displayName: "Raíz", expectedCategory: "necklaces", sortOrder: 6 },
]

export interface CategoryRecord {
  id: string
  name: string
  nameEs: string
  slug: string
  description: string
  descriptionEs: string
  image: string | null
  isActive: boolean
  isFeatured: boolean
  sortOrder: number
  productCount: number
  activeProductCount: number
  createdAt?: string
}

export interface CollectionSummary {
  id: string
  name: string
  nameEs: string
  subtitle: string
  subtitleEs: string
  tagline: string
  taglineEs: string
  slug: string
  description: string
  descriptionEs: string
  image: string | null
  bannerImage: string | null
  primaryColor: string | null
  isActive: boolean
  isFeatured: boolean
  sortOrder: number
  productIds: string[]
  productCount: number
  activeProductCount: number
  createdAt?: string
}

export interface SaveCategoryInput {
  name: string
  nameEs?: string | null
  slug: string
  description?: string | null
  descriptionEs?: string | null
  image?: string | null
  isActive?: boolean
  isFeatured?: boolean
  sortOrder?: number | string | null
}

export interface SaveCollectionInput {
  name: string
  nameEs?: string | null
  subtitle?: string | null
  subtitleEs?: string | null
  tagline?: string | null
  taglineEs?: string | null
  slug: string
  description?: string | null
  descriptionEs?: string | null
  image?: string | null
  bannerImage?: string | null
  primaryColor?: string | null
  isActive?: boolean
  isFeatured?: boolean
  sortOrder?: number | string | null
  productIds?: string[]
}

export function stripDiacritics(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
}

export function slugifyCatalogSlug(raw: string): string {
  return stripDiacritics(raw)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function normalizeHexColor(raw?: string | null): string | null {
  const clean = String(raw || "").trim()
  if (!clean) return null
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(clean)) {
    return clean.toUpperCase()
  }
  return null
}

export function parseSortOrder(raw?: number | string | null, fallback = 0): number {
  if (raw === undefined || raw === null || String(raw).trim() === "") return fallback
  const num = Number(raw)
  if (!Number.isFinite(num)) return fallback
  return Math.trunc(num)
}

export function deduplicateIds(ids?: string[] | null): string[] {
  if (!Array.isArray(ids)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of ids) {
    const clean = String(id || "").trim()
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
  }
  return out
}

export function formatSlugAsTitle(slug: string): string {
  const clean = String(slug || "").trim()
  if (!clean) return "Uncategorized"
  return clean
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ")
}

/**
 * Matches an existing database product against the intended RAÍCES collection pieces
 * using word-boundary, accent-insensitive comparison so short names like "Fe" or "Raíz"
 * never false-match unrelated products (e.g. "Featured").
 */
export function matchIntendedRaicesProduct(product: {
  name?: string | null
  nameEs?: string | null
  slug?: string | null
}): (typeof RAICES_INTENDED_PRODUCTS)[number] | null {
  const candidates = [product.name, product.nameEs, product.slug]
    .filter(Boolean)
    .map((v) =>
      stripDiacritics(String(v || ""))
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
    )
    .filter(Boolean)

  for (const spec of RAICES_INTENDED_PRODUCTS) {
    const tokenRegex = new RegExp(`(^|\\s)${spec.key}($|\\s)`, "i")
    for (const candidate of candidates) {
      if (candidate === spec.key || tokenRegex.test(candidate)) {
        return spec
      }
    }
  }

  return null
}

function isMissingTableOrColumnError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "").toLowerCase()
  const code = String((err as any)?.code || "")
  return (
    code === "P2021" ||
    code === "P2022" ||
    msg.includes("does not exist") ||
    msg.includes("unknown arg") ||
    msg.includes("unknown field")
  )
}

export function createCategoryService(db: any) {
  async function getProductCountsByCategory(): Promise<
    Map<string, { total: number; active: number }>
  > {
    const counts = new Map<string, { total: number; active: number }>()
    if (!db.product || typeof db.product.findMany !== "function") return counts

    const products = await db.product.findMany({
      where: { NOT: { slug: { startsWith: "deleted-" } } },
      select: { category: true, isActive: true },
    })

    for (const p of products || []) {
      const key = slugifyCatalogSlug(p.category || "")
      if (!key) continue
      const current = counts.get(key) || { total: 0, active: 0 }
      current.total += 1
      if (p.isActive) current.active += 1
      counts.set(key, current)
    }

    return counts
  }

  async function listCategories(options?: {
    activeOnly?: boolean
    featuredOnly?: boolean
    includeProductCounts?: boolean
    includeOrphanProductCategories?: boolean
  }): Promise<CategoryRecord[]> {
    const activeOnly = Boolean(options?.activeOnly)
    const featuredOnly = Boolean(options?.featuredOnly)
    const includeCounts = options?.includeProductCounts !== false
    const includeOrphans = options?.includeOrphanProductCategories ?? !activeOnly

    const countsMap = includeCounts || includeOrphans ? await getProductCountsByCategory() : new Map()

    let rows: any[] = []
    let categoryTableAvailable = Boolean(db.category && typeof db.category.findMany === "function")

    if (categoryTableAvailable) {
      try {
        rows = await db.category.findMany({
          where: {
            ...(activeOnly ? { isActive: true } : {}),
            ...(featuredOnly ? { isFeatured: true } : {}),
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        })
      } catch (err) {
        if (isMissingTableOrColumnError(err)) {
          categoryTableAvailable = false
          rows = []
        } else {
          throw err
        }
      }
    }

    // Graceful fallback if Category table hasn't been migrated or seeded yet
    if (!categoryTableAvailable || (rows.length === 0 && !featuredOnly)) {
      const legacyMap = new Map<string, any>()
      if (db.collection && typeof db.collection.findMany === "function") {
        try {
          const legacyRows = await db.collection.findMany({
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          })
          for (const lr of legacyRows || []) {
            const slug = slugifyCatalogSlug(lr.slug || lr.name || "")
            if (
              slug &&
              LEGACY_CATEGORY_SLUGS.has(slug) &&
              slug !== "best-sellers" &&
              slug !== "diamond-rings"
            ) {
              legacyMap.set(slug, lr)
            }
          }
        } catch {
          // Ignore fallback errors
        }
      }

      if (!categoryTableAvailable || rows.length === 0) {
        rows = DEFAULT_BASELINE_CATEGORIES.map((def) => {
          const legacy = legacyMap.get(def.slug)
          return {
            id: legacy ? `legacy_${legacy.id}` : `default_${def.slug}`,
            name: legacy?.name || def.name,
            nameEs: legacy?.nameEs || def.nameEs,
            slug: def.slug,
            description: legacy?.description || def.description,
            descriptionEs: legacy?.descriptionEs || def.descriptionEs,
            image: legacy?.image || null,
            isActive: legacy?.isActive ?? true,
            isFeatured: def.isFeatured,
            sortOrder: legacy?.sortOrder ?? def.sortOrder,
          }
        }).filter((row) => (!activeOnly || row.isActive) && (!featuredOnly || row.isFeatured))
      }
    }

    const bySlug = new Map<string, CategoryRecord>()
    for (const row of rows) {
      const slug = slugifyCatalogSlug(row.slug || row.name || "")
      if (!slug) continue
      const countEntry = countsMap.get(slug) || { total: 0, active: 0 }
      bySlug.set(slug, {
        id: row.id,
        name: row.name,
        nameEs: row.nameEs || row.name,
        slug,
        description: row.description || "",
        descriptionEs: row.descriptionEs || row.description || "",
        image: row.image || null,
        isActive: row.isActive !== false,
        isFeatured: Boolean(row.isFeatured),
        sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : 0,
        productCount: countEntry.total,
        activeProductCount: countEntry.active,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : undefined,
      })
    }

    if (includeOrphans) {
      for (const [slug, countEntry] of countsMap.entries()) {
        if (!bySlug.has(slug)) {
          const label = formatSlugAsTitle(slug)
          bySlug.set(slug, {
            id: `inferred_${slug}`,
            name: label,
            nameEs: label,
            slug,
            description: "",
            descriptionEs: "",
            image: null,
            isActive: true,
            isFeatured: false,
            sortOrder: 999,
            productCount: countEntry.total,
            activeProductCount: countEntry.active,
          })
        }
      }
    }

    return Array.from(bySlug.values()).sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
      return a.name.localeCompare(b.name)
    })
  }

  async function getCategoryBySlug(
    rawSlug: string,
    options?: { activeOnly?: boolean }
  ): Promise<CategoryRecord | null> {
    const slug = slugifyCatalogSlug(rawSlug)
    if (!slug) return null
    const targetSlug = slug === "diamond-rings" ? "rings" : slug

    if (db.category && typeof db.category.findUnique === "function") {
      try {
        const row = await db.category.findUnique({ where: { slug: targetSlug } })
        if (row) {
          if (options?.activeOnly && !row.isActive) return null
          const counts = await getProductCountsByCategory()
          const c = counts.get(targetSlug) || { total: 0, active: 0 }
          return {
            id: row.id,
            name: slug === "diamond-rings" ? "Diamond Rings" : row.name,
            nameEs:
              slug === "diamond-rings"
                ? "Anillos de Diamantes"
                : row.nameEs || row.name,
            slug: targetSlug,
            description: row.description || "",
            descriptionEs: row.descriptionEs || row.description || "",
            image: row.image || null,
            isActive: row.isActive !== false,
            isFeatured: Boolean(row.isFeatured),
            sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : 0,
            productCount: c.total,
            activeProductCount: c.active,
            createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : undefined,
          }
        }
      } catch (err) {
        if (!isMissingTableOrColumnError(err)) throw err
      }
    }

    const all = await listCategories({ activeOnly: options?.activeOnly, includeProductCounts: true })
    const hit = all.find((c) => c.slug === targetSlug)
    if (!hit) return null
    if (slug === "diamond-rings") {
      return {
        ...hit,
        name: "Diamond Rings",
        nameEs: "Anillos de Diamantes",
      }
    }
    return hit
  }

  async function createCategory(input: SaveCategoryInput) {
    const name = String(input.name || "").trim()
    const slug = slugifyCatalogSlug(input.slug || name)

    if (!name || !slug) {
      throw new Error("Category name and URL slug are required.")
    }
    if (RESERVED_CATALOG_SLUGS.has(slug)) {
      throw new Error(`"${slug}" is a reserved URL slug and cannot be used for a category.`)
    }

    const existing = await db.category.findUnique({ where: { slug } })
    if (existing) {
      throw new Error(`Another category already uses the slug "${slug}".`)
    }

    // Prevent URL collision with an active non-legacy Collection
    if (db.collection && typeof db.collection.findUnique === "function") {
      try {
        const colCollision = await db.collection.findUnique({ where: { slug } })
        if (colCollision && !colCollision.isLegacyCategory) {
          throw new Error(
            `A collection already uses "/collections/${slug}". Choose a unique category slug.`
          )
        }
      } catch (err: any) {
        if (String(err?.message || "").includes("already uses")) throw err
      }
    }

    const created = await db.category.create({
      data: {
        name,
        nameEs: String(input.nameEs || "").trim() || null,
        slug,
        description: String(input.description || "").trim() || null,
        descriptionEs: String(input.descriptionEs || "").trim() || null,
        image: input.image || null,
        isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
        isFeatured: input.isFeatured !== undefined ? Boolean(input.isFeatured) : false,
        sortOrder: parseSortOrder(input.sortOrder, 0),
      },
    })

    return created
  }

  async function updateCategory(id: string, input: SaveCategoryInput) {
    const existing = await db.category.findUnique({ where: { id } })
    if (!existing) {
      throw new Error("Category not found.")
    }

    const name = String(input.name || "").trim()
    const slug = slugifyCatalogSlug(input.slug || name)

    if (!name || !slug) {
      throw new Error("Category name and URL slug are required.")
    }
    if (RESERVED_CATALOG_SLUGS.has(slug)) {
      throw new Error(`"${slug}" is a reserved URL slug and cannot be used for a category.`)
    }

    const duplicate = await db.category.findUnique({ where: { slug } })
    if (duplicate && duplicate.id !== id) {
      throw new Error(`Another category already uses the slug "${slug}".`)
    }

    if (db.collection && typeof db.collection.findUnique === "function") {
      try {
        const colCollision = await db.collection.findUnique({ where: { slug } })
        if (colCollision && !colCollision.isLegacyCategory) {
          throw new Error(
            `A collection already uses "/collections/${slug}". Choose a unique category slug.`
          )
        }
      } catch (err: any) {
        if (String(err?.message || "").includes("already uses")) throw err
      }
    }

    const updatePayload: Record<string, any> = {
      name,
      nameEs: String(input.nameEs || "").trim() || null,
      slug,
      description: String(input.description || "").trim() || null,
      descriptionEs: String(input.descriptionEs || "").trim() || null,
      sortOrder: parseSortOrder(input.sortOrder, existing.sortOrder ?? 0),
    }

    if (input.isActive !== undefined) {
      updatePayload.isActive = Boolean(input.isActive)
    }
    if (input.isFeatured !== undefined) {
      updatePayload.isFeatured = Boolean(input.isFeatured)
    }
    if (input.image !== undefined) {
      updatePayload.image = input.image || null
    }

    const oldSlug = slugifyCatalogSlug(existing.slug)

    const updated = await db.category.update({
      where: { id },
      data: updatePayload,
    })

    // Synchronize products referencing the old category slug so no product becomes orphaned
    if (oldSlug && oldSlug !== slug && db.product && typeof db.product.updateMany === "function") {
      await db.product.updateMany({
        where: { category: { equals: oldSlug, mode: "insensitive" } },
        data: { category: slug },
      })
    }

    return { updated, previousSlug: oldSlug }
  }

  async function toggleCategoryStatus(id: string, isActive: boolean) {
    const existing = await db.category.findUnique({ where: { id } })
    if (!existing) throw new Error("Category not found.")
    return db.category.update({
      where: { id },
      data: { isActive: Boolean(isActive) },
    })
  }

  async function toggleCategoryFeatured(id: string, isFeatured: boolean) {
    const existing = await db.category.findUnique({ where: { id } })
    if (!existing) throw new Error("Category not found.")
    return db.category.update({
      where: { id },
      data: { isFeatured: Boolean(isFeatured) },
    })
  }

  async function deleteCategory(id: string) {
    const existing = await db.category.findUnique({ where: { id } })
    if (!existing) throw new Error("Category not found.")

    const counts = await getProductCountsByCategory()
    const slug = slugifyCatalogSlug(existing.slug)
    const assigned = counts.get(slug)?.total || 0
    if (assigned > 0) {
      throw new Error(
        `Cannot delete category "${existing.name}" because ${assigned} product(s) are assigned to it. Reassign those products first.`
      )
    }

    await db.category.delete({ where: { id } })
    return { deletedSlug: slug }
  }

  return {
    listCategories,
    getCategoryBySlug,
    createCategory,
    updateCategory,
    toggleCategoryStatus,
    toggleCategoryFeatured,
    deleteCategory,
  }
}

export function createCollectionService(db: any) {
  function formatCollectionRow(row: any): CollectionSummary {
    const links: any[] = Array.isArray(row.products) ? row.products : []
    const validLinks = links
      .filter((link) => {
        if (!link?.product) return Boolean(link?.productId)
        return !String(link.product.slug || "").startsWith("deleted-")
      })
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))

    const productIds = deduplicateIds(validLinks.map((l) => l.productId))
    const activeProductCount = validLinks.filter(
      (l) => !l.product || l.product.isActive !== false
    ).length

    return {
      id: row.id,
      name: row.name,
      nameEs: row.nameEs || row.name,
      subtitle: row.subtitle || "",
      subtitleEs: row.subtitleEs || row.subtitle || "",
      tagline: row.tagline || "",
      taglineEs: row.taglineEs || row.tagline || "",
      slug: slugifyCatalogSlug(row.slug || row.name),
      description: row.description || "",
      descriptionEs: row.descriptionEs || row.description || "",
      image: row.image || null,
      bannerImage: row.bannerImage || null,
      primaryColor: normalizeHexColor(row.primaryColor),
      isActive: row.isActive !== false,
      isFeatured: Boolean(row.isFeatured),
      sortOrder: typeof row.sortOrder === "number" ? row.sortOrder : 0,
      productIds,
      productCount: productIds.length,
      activeProductCount,
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : undefined,
    }
  }

  async function listCollections(options?: {
    activeOnly?: boolean
    featuredOnly?: boolean
    includeLegacy?: boolean
  }): Promise<CollectionSummary[]> {
    const activeOnly = Boolean(options?.activeOnly)
    const featuredOnly = Boolean(options?.featuredOnly)
    const includeLegacy = Boolean(options?.includeLegacy)

    if (!db.collection || typeof db.collection.findMany !== "function") {
      return []
    }

    let rows: any[] = []
    try {
      rows = await db.collection.findMany({
        where: {
          ...(!includeLegacy ? { isLegacyCategory: false } : {}),
          ...(activeOnly ? { isActive: true } : {}),
          ...(featuredOnly ? { isFeatured: true } : {}),
        },
        include: {
          products: {
            include: {
              product: {
                select: { id: true, slug: true, isActive: true },
              },
            },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      })
    } catch (err) {
      if (isMissingTableOrColumnError(err)) {
        // Fallback if new Collection columns haven't been migrated yet
        const fallbackRows = await db.collection.findMany({
          where: activeOnly ? { isActive: true } : undefined,
          include: {
            products: {
              include: {
                product: { select: { id: true, slug: true, isActive: true } },
              },
              orderBy: { sortOrder: "asc" },
            },
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        })
        rows = (fallbackRows || []).filter((r: any) => {
          const slug = slugifyCatalogSlug(r.slug || r.name || "")
          if (!includeLegacy && LEGACY_CATEGORY_SLUGS.has(slug)) return false
          if (featuredOnly && !r.isFeatured) return false
          return true
        })
      } else {
        throw err
      }
    }

    return rows.map(formatCollectionRow)
  }

  async function getCollectionBySlug(
    rawSlug: string,
    options?: { activeOnly?: boolean; includeLegacy?: boolean }
  ): Promise<CollectionSummary | null> {
    const slug = slugifyCatalogSlug(rawSlug)
    if (!slug || !db.collection || typeof db.collection.findUnique !== "function") {
      return null
    }

    let row: any = null
    try {
      row = await db.collection.findUnique({
        where: { slug },
        include: {
          products: {
            include: {
              product: {
                select: { id: true, slug: true, isActive: true },
              },
            },
            orderBy: { sortOrder: "asc" },
          },
        },
      })
    } catch (err) {
      if (isMissingTableOrColumnError(err)) {
        return null
      }
      throw err
    }

    if (!row) return null
    if (!options?.includeLegacy && row.isLegacyCategory) return null
    if (options?.activeOnly && !row.isActive) return null

    return formatCollectionRow(row)
  }

  async function syncCollectionProducts(collectionId: string, rawProductIds: string[]) {
    if (!db.collectionProduct) return
    const productIds = deduplicateIds(rawProductIds)

    if (typeof db.collectionProduct.deleteMany === "function") {
      await db.collectionProduct.deleteMany({
        where:
          productIds.length > 0
            ? { collectionId, productId: { notIn: productIds } }
            : { collectionId },
      })
    }

    for (let i = 0; i < productIds.length; i++) {
      const productId = productIds[i]
      if (typeof db.collectionProduct.upsert === "function") {
        await db.collectionProduct.upsert({
          where: {
            collectionId_productId: { collectionId, productId },
          },
          update: { sortOrder: i },
          create: {
            collectionId,
            productId,
            sortOrder: i,
          },
        })
      } else if (typeof db.collectionProduct.create === "function") {
        await db.collectionProduct.create({
          data: { collectionId, productId, sortOrder: i },
        })
      }
    }
  }

  async function syncProductCollections(productId: string, rawCollectionIds: string[]) {
    if (!productId || !db.collectionProduct) return
    const collectionIds = deduplicateIds(rawCollectionIds)

    // Only allow linking to real (non-legacy) collections that exist
    let validCollectionIds = collectionIds
    if (collectionIds.length > 0 && db.collection && typeof db.collection.findMany === "function") {
      try {
        const existingCols = await db.collection.findMany({
          where: { id: { in: collectionIds }, isLegacyCategory: false },
          select: { id: true },
        })
        validCollectionIds = existingCols.map((c: any) => c.id)
      } catch (err) {
        if (!isMissingTableOrColumnError(err)) throw err
      }
    }

    // Read existing memberships so we preserve sortOrder on kept collections
    const existingLinks =
      typeof db.collectionProduct.findMany === "function"
        ? await db.collectionProduct.findMany({ where: { productId } })
        : []
    const existingSet = new Set(existingLinks.map((l: any) => l.collectionId))

    if (typeof db.collectionProduct.deleteMany === "function") {
      await db.collectionProduct.deleteMany({
        where:
          validCollectionIds.length > 0
            ? { productId, collectionId: { notIn: validCollectionIds } }
            : { productId },
      })
    }

    for (const collectionId of validCollectionIds) {
      if (existingSet.has(collectionId)) continue
      const existingCount =
        typeof db.collectionProduct.count === "function"
          ? await db.collectionProduct.count({ where: { collectionId } })
          : 0
      if (typeof db.collectionProduct.upsert === "function") {
        await db.collectionProduct.upsert({
          where: { collectionId_productId: { collectionId, productId } },
          update: {},
          create: {
            collectionId,
            productId,
            sortOrder: existingCount,
          },
        })
      } else if (typeof db.collectionProduct.create === "function") {
        await db.collectionProduct.create({
          data: {
            collectionId,
            productId,
            sortOrder: existingCount,
          },
        })
      }
    }
  }

  async function getProductCollectionsMap(
    productIds?: string[],
    options?: { activeOnly?: boolean }
  ): Promise<
    Record<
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
  > {
    const map: Record<
      string,
      Array<{
        id: string
        name: string
        nameEs: string
        slug: string
        primaryColor: string | null
        isActive: boolean
      }>
    > = {}

    if (!db.collectionProduct || typeof db.collectionProduct.findMany !== "function") {
      return map
    }

    let links: any[] = []
    try {
      links = await db.collectionProduct.findMany({
        where: {
          ...(productIds && productIds.length > 0 ? { productId: { in: productIds } } : {}),
          collection: {
            isLegacyCategory: false,
            ...(options?.activeOnly ? { isActive: true } : {}),
          },
        },
        include: {
          collection: {
            select: {
              id: true,
              name: true,
              nameEs: true,
              slug: true,
              primaryColor: true,
              isActive: true,
              sortOrder: true,
            },
          },
        },
        orderBy: { sortOrder: "asc" },
      })
    } catch (err) {
      if (isMissingTableOrColumnError(err)) {
        return map
      }
      throw err
    }

    for (const link of links || []) {
      if (!link?.collection) continue
      const col = link.collection
      if (!map[link.productId]) map[link.productId] = []
      if (!map[link.productId].some((c) => c.id === col.id)) {
        map[link.productId].push({
          id: col.id,
          name: col.name,
          nameEs: col.nameEs || col.name,
          slug: slugifyCatalogSlug(col.slug),
          primaryColor: normalizeHexColor(col.primaryColor),
          isActive: col.isActive !== false,
        })
      }
    }

    return map
  }

  async function createCollection(input: SaveCollectionInput) {
    const name = String(input.name || "").trim()
    const slug = slugifyCatalogSlug(input.slug || name)

    if (!name || !slug) {
      throw new Error("Collection name and URL slug are required.")
    }
    if (RESERVED_CATALOG_SLUGS.has(slug)) {
      throw new Error(`"${slug}" is a reserved URL slug and cannot be used for a collection.`)
    }

    const existing = await db.collection.findUnique({ where: { slug } })
    if (existing) {
      throw new Error(`Another collection already uses the URL slug "${slug}".`)
    }

    if (db.category && typeof db.category.findUnique === "function") {
      try {
        const catCollision = await db.category.findUnique({ where: { slug } })
        if (catCollision) {
          throw new Error(
            `A product category already uses "/collections/${slug}". Choose a unique collection slug.`
          )
        }
      } catch (err: any) {
        if (String(err?.message || "").includes("already uses")) throw err
      }
    }

    const created = await db.collection.create({
      data: {
        name,
        nameEs: String(input.nameEs || "").trim() || null,
        subtitle: String(input.subtitle || "").trim() || null,
        subtitleEs: String(input.subtitleEs || "").trim() || null,
        tagline: String(input.tagline || "").trim() || null,
        taglineEs: String(input.taglineEs || "").trim() || null,
        slug,
        description: String(input.description || "").trim() || null,
        descriptionEs: String(input.descriptionEs || "").trim() || null,
        image: input.image || null,
        bannerImage: input.bannerImage || null,
        primaryColor: normalizeHexColor(input.primaryColor),
        isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
        isFeatured: input.isFeatured !== undefined ? Boolean(input.isFeatured) : false,
        isLegacyCategory: false,
        sortOrder: parseSortOrder(input.sortOrder, 0),
      },
    })

    if (Array.isArray(input.productIds)) {
      await syncCollectionProducts(created.id, input.productIds)
    }

    return getCollectionBySlug(created.slug)
  }

  async function updateCollection(id: string, input: SaveCollectionInput) {
    const existing = await db.collection.findUnique({ where: { id } })
    if (!existing) {
      throw new Error("Collection not found.")
    }

    const name = String(input.name || "").trim()
    const slug = slugifyCatalogSlug(input.slug || name)

    if (!name || !slug) {
      throw new Error("Collection name and URL slug are required.")
    }
    if (RESERVED_CATALOG_SLUGS.has(slug)) {
      throw new Error(`"${slug}" is a reserved URL slug and cannot be used for a collection.`)
    }

    const duplicate = await db.collection.findUnique({ where: { slug } })
    if (duplicate && duplicate.id !== id) {
      throw new Error(`Another collection already uses the URL slug "${slug}".`)
    }

    if (db.category && typeof db.category.findUnique === "function") {
      try {
        const catCollision = await db.category.findUnique({ where: { slug } })
        if (catCollision) {
          throw new Error(
            `A product category already uses "/collections/${slug}". Choose a unique collection slug.`
          )
        }
      } catch (err: any) {
        if (String(err?.message || "").includes("already uses")) throw err
      }
    }

    const updateData: Record<string, any> = {
      name,
      nameEs: String(input.nameEs || "").trim() || null,
      subtitle: String(input.subtitle || "").trim() || null,
      subtitleEs: String(input.subtitleEs || "").trim() || null,
      tagline: String(input.tagline || "").trim() || null,
      taglineEs: String(input.taglineEs || "").trim() || null,
      slug,
      description: String(input.description || "").trim() || null,
      descriptionEs: String(input.descriptionEs || "").trim() || null,
      primaryColor: normalizeHexColor(input.primaryColor),
      isLegacyCategory: false,
      sortOrder: parseSortOrder(input.sortOrder, existing.sortOrder ?? 0),
    }

    if (input.isActive !== undefined) {
      updateData.isActive = Boolean(input.isActive)
    }
    if (input.isFeatured !== undefined) {
      updateData.isFeatured = Boolean(input.isFeatured)
    }
    if (input.image !== undefined) {
      updateData.image = input.image || null
    }
    if (input.bannerImage !== undefined) {
      updateData.bannerImage = input.bannerImage || null
    }

    const previousSlug = slugifyCatalogSlug(existing.slug)

    await db.collection.update({
      where: { id },
      data: updateData,
    })

    if (Array.isArray(input.productIds)) {
      await syncCollectionProducts(id, input.productIds)
    }

    const refreshed = await getCollectionBySlug(slug)
    return { collection: refreshed, previousSlug }
  }

  async function toggleCollectionStatus(id: string, isActive: boolean) {
    const existing = await db.collection.findUnique({ where: { id } })
    if (!existing) throw new Error("Collection not found.")
    return db.collection.update({
      where: { id },
      data: { isActive: Boolean(isActive) },
    })
  }

  async function toggleCollectionFeatured(id: string, isFeatured: boolean) {
    const existing = await db.collection.findUnique({ where: { id } })
    if (!existing) throw new Error("Collection not found.")
    return db.collection.update({
      where: { id },
      data: { isFeatured: Boolean(isFeatured) },
    })
  }

  async function deleteCollection(id: string) {
    const existing = await db.collection.findUnique({ where: { id } })
    if (!existing) throw new Error("Collection not found.")
    await db.collection.delete({ where: { id } })
    return { deletedSlug: slugifyCatalogSlug(existing.slug) }
  }

  /**
   * Inspects the existing database state and safely configures the RAÍCES collection:
   * - Reuses any existing RAÍCES record in Collection (never creates duplicates, never deletes data).
   * - Preserves already-uploaded cover and banner image URLs (and discovers uploaded 16:9 RAÍCES
   *   banner from MediaAsset if bannerImage is not yet set).
   * - Migrates traditional category rows from Collection -> Category without deleting existing data.
   * - Assigns ONLY existing database products matching Cocora, Legado, Esencia, Fe, Cumbre, Raíz
   *   without creating placeholder products, inventing SKUs, or modifying pricing.
   */
  async function configureRaicesCollection(options?: {
    dryRun?: boolean
    bannerImageUrl?: string | null
    coverImageUrl?: string | null
  }) {
    const dryRun = Boolean(options?.dryRun)

    // 1. Inspect existing Collection rows
    const allCollections = await db.collection.findMany({
      include: { products: true },
      orderBy: { createdAt: "asc" },
    })

    const existingRaicesRecord =
      allCollections.find((c: any) => {
        const s = slugifyCatalogSlug(c.slug || "")
        const n = stripDiacritics(c.name || "").toLowerCase().trim()
        return s === "raices" || n === "raices"
      }) || null

    // 2. Inspect MediaAsset for any uploaded RAÍCES 16:9 banner if bannerImage is missing
    let discoveredBannerUrl: string | null =
      options?.bannerImageUrl || existingRaicesRecord?.bannerImage || null

    if (!discoveredBannerUrl && db.mediaAsset && typeof db.mediaAsset.findMany === "function") {
      try {
        const mediaRows = await db.mediaAsset.findMany({
          orderBy: { createdAt: "desc" },
        })
        const raicesMedia = (mediaRows || []).find((m: any) => {
          const text = stripDiacritics(`${m.url || ""} ${m.alt || ""} ${m.altEs || ""}`).toLowerCase()
          const isRaices = text.includes("raices") || text.includes("emerald")
          const isWide = m.width && m.height ? m.width / m.height >= 1.5 : text.includes("banner") || text.includes("16")
          return isRaices && isWide
        })
        if (raicesMedia?.url) {
          discoveredBannerUrl = raicesMedia.url
        }
      } catch {
        // Ignore if MediaAsset unavailable
      }
    }

    const preservedCoverUrl: string | null =
      options?.coverImageUrl || existingRaicesRecord?.image || null

    // 3. Migrate traditional categories from Collection -> Category safely (non-destructive)
    const migratedCategories: string[] = []
    if (!dryRun && db.category && typeof db.category.upsert === "function") {
      for (const col of allCollections) {
        const slug = slugifyCatalogSlug(col.slug || col.name || "")
        if (
          slug &&
          LEGACY_CATEGORY_SLUGS.has(slug) &&
          slug !== "best-sellers" &&
          slug !== "diamond-rings"
        ) {
          await db.category.upsert({
            where: { slug },
            update: {}, // Never overwrite already-configured Category records
            create: {
              name: col.name,
              nameEs: col.nameEs || col.name,
              slug,
              description: col.description || null,
              descriptionEs: col.descriptionEs || null,
              image: col.image || null,
              isActive: col.isActive !== false,
              isFeatured: true,
              sortOrder: col.sortOrder ?? 0,
            },
          })
          if (!col.isLegacyCategory) {
            await db.collection.update({
              where: { id: col.id },
              data: { isLegacyCategory: true },
            })
          }
          migratedCategories.push(slug)
        }
      }

      for (const def of DEFAULT_BASELINE_CATEGORIES) {
        await db.category.upsert({
          where: { slug: def.slug },
          update: {},
          create: {
            name: def.name,
            nameEs: def.nameEs,
            slug: def.slug,
            description: def.description,
            descriptionEs: def.descriptionEs,
            isActive: true,
            isFeatured: def.isFeatured,
            sortOrder: def.sortOrder,
          },
        })
      }
    }

    // 4. Inspect existing products and find ONLY existing matching RAÍCES products
    const allProducts = await db.product.findMany({
      where: { NOT: { slug: { startsWith: "deleted-" } } },
      orderBy: { createdAt: "asc" },
    })

    const matchedProducts: Array<{
      id: string
      name: string
      slug: string
      currentCategory: string
      expectedCategory: string
      isActive: boolean
      sortOrder: number
    }> = []
    const matchedKeys = new Set<string>()

    for (const p of allProducts || []) {
      const spec = matchIntendedRaicesProduct(p)
      if (spec) {
        matchedKeys.add(spec.key)
        matchedProducts.push({
          id: p.id,
          name: p.name,
          slug: p.slug,
          currentCategory: String(p.category || "").toLowerCase(),
          expectedCategory: spec.expectedCategory,
          isActive: Boolean(p.isActive),
          sortOrder: spec.sortOrder,
        })
      }
    }

    matchedProducts.sort((a, b) => a.sortOrder - b.sortOrder)

    const missingIntendedProducts = RAICES_INTENDED_PRODUCTS.filter(
      (spec) => !matchedKeys.has(spec.key)
    ).map((spec) => ({
      name: spec.displayName,
      expectedCategory: spec.expectedCategory,
    }))

    // 5. Reuse existing RAÍCES record or create once if absent
    let collectionId = existingRaicesRecord?.id || null
    let actionTaken: "reused_and_updated" | "created" | "dry_run" = dryRun
      ? "dry_run"
      : existingRaicesRecord
      ? "reused_and_updated"
      : "created"

    if (!dryRun) {
      if (existingRaicesRecord) {
        const updated = await db.collection.update({
          where: { id: existingRaicesRecord.id },
          data: {
            name: RAICES_CONFIG.name,
            nameEs: existingRaicesRecord.nameEs || RAICES_CONFIG.nameEs,
            subtitle: existingRaicesRecord.subtitle || RAICES_CONFIG.subtitle,
            subtitleEs: existingRaicesRecord.subtitleEs || RAICES_CONFIG.subtitleEs,
            tagline: existingRaicesRecord.tagline || RAICES_CONFIG.tagline,
            taglineEs: existingRaicesRecord.taglineEs || RAICES_CONFIG.taglineEs,
            slug: RAICES_CONFIG.slug,
            description: existingRaicesRecord.description || RAICES_CONFIG.description,
            descriptionEs: existingRaicesRecord.descriptionEs || RAICES_CONFIG.descriptionEs,
            image: preservedCoverUrl,
            bannerImage: discoveredBannerUrl,
            primaryColor: existingRaicesRecord.primaryColor || RAICES_CONFIG.primaryColor,
            isActive: true,
            isFeatured: true,
            isLegacyCategory: false,
            sortOrder: existingRaicesRecord.sortOrder || 1,
          },
        })
        collectionId = updated.id
      } else {
        const created = await db.collection.create({
          data: {
            name: RAICES_CONFIG.name,
            nameEs: RAICES_CONFIG.nameEs,
            subtitle: RAICES_CONFIG.subtitle,
            subtitleEs: RAICES_CONFIG.subtitleEs,
            tagline: RAICES_CONFIG.tagline,
            taglineEs: RAICES_CONFIG.taglineEs,
            slug: RAICES_CONFIG.slug,
            description: RAICES_CONFIG.description,
            descriptionEs: RAICES_CONFIG.descriptionEs,
            image: preservedCoverUrl,
            bannerImage: discoveredBannerUrl,
            primaryColor: RAICES_CONFIG.primaryColor,
            isActive: true,
            isFeatured: true,
            isLegacyCategory: false,
            sortOrder: 1,
          },
        })
        collectionId = created.id
      }

      // Link ONLY existing matched products without overwriting existing assignments or modifying products
      if (collectionId) {
        for (const mp of matchedProducts) {
          await db.collectionProduct.upsert({
            where: {
              collectionId_productId: {
                collectionId,
                productId: mp.id,
              },
            },
            update: { sortOrder: mp.sortOrder },
            create: {
              collectionId,
              productId: mp.id,
              sortOrder: mp.sortOrder,
            },
          })
        }
      }
    }

    return {
      dryRun,
      actionTaken,
      reusedExistingRecord: Boolean(existingRaicesRecord),
      collectionId,
      slug: RAICES_CONFIG.slug,
      publicUrl: `/collections/${RAICES_CONFIG.slug}`,
      preservedCoverUrl,
      bannerImageUrl: discoveredBannerUrl,
      migratedCategories,
      assignedProducts: matchedProducts,
      missingIntendedProducts,
    }
  }

  return {
    listCollections,
    getCollectionBySlug,
    createCollection,
    updateCollection,
    toggleCollectionStatus,
    toggleCollectionFeatured,
    deleteCollection,
    syncCollectionProducts,
    syncProductCollections,
    getProductCollectionsMap,
    configureRaicesCollection,
  }
}
