import { db } from "@/lib/db"
import { ProductsClient } from "./products-client"
import { createAdminProductService } from "@/lib/admin-products"
import { createCategoryService, createCollectionService } from "@/lib/catalog-taxonomy"

export const dynamic = "force-dynamic"

export default async function ProductsPage() {
  const productService = createAdminProductService(db)
  const categoryService = createCategoryService(db)
  const collectionService = createCollectionService(db)

  const [dbProducts, metaStore, categories, collections] = await Promise.all([
    db.product.findMany({
      where: { NOT: { slug: { startsWith: "deleted-" } } },
      orderBy: { createdAt: "desc" },
    }),
    productService.getCatalogMetadata(),
    categoryService.listCategories({
      activeOnly: false,
      includeProductCounts: false,
      includeOrphanProductCategories: true,
    }),
    collectionService.listCollections({ activeOnly: false, includeLegacy: false }),
  ])

  const collectionsMap = await collectionService.getProductCollectionsMap(
    dbProducts.map((p) => p.id)
  )

  const formattedProducts = await Promise.all(
    dbProducts.map((p) => productService.formatProductForAdmin(p, metaStore, collectionsMap))
  )

  return (
    <ProductsClient
      initialProducts={formattedProducts}
      initialLowStockThreshold={metaStore.lowStockThreshold}
      categories={categories.map((c) => ({
        value: c.slug,
        label: c.name,
        isActive: c.isActive,
      }))}
      collections={collections.map((c) => ({
        id: c.id,
        name: c.name,
        nameEs: c.nameEs,
        subtitle: c.subtitle,
        slug: c.slug,
        primaryColor: c.primaryColor,
        isActive: c.isActive,
      }))}
    />
  )
}
