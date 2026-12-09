import { CategoriesClient } from "./categories-client"
import { db } from "@/lib/db"
import { createCategoryService } from "@/lib/catalog-taxonomy"

export const dynamic = "force-dynamic"

export default async function CategoriesPage() {
  const categoryService = createCategoryService(db)
  const categories = await categoryService.listCategories({
    activeOnly: false,
    includeProductCounts: true,
    includeOrphanProductCategories: true,
  })

  return <CategoriesClient categories={categories} />
}
