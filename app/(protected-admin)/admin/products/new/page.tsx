import { db } from "@/lib/db"
import { createCategoryService, createCollectionService } from "@/lib/catalog-taxonomy"
import { NewProductClient } from "./new-product-client"

export const dynamic = "force-dynamic"

export default async function NewProductPage() {
  const categoryService = createCategoryService(db)
  const collectionService = createCollectionService(db)

  const [categories, collections] = await Promise.all([
    categoryService.listCategories({ activeOnly: false, includeProductCounts: false }),
    collectionService.listCollections({ activeOnly: false, includeLegacy: false }),
  ])

  return (
    <NewProductClient
      categories={categories.map((c) => ({
        slug: c.slug,
        name: c.name,
        nameEs: c.nameEs,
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
