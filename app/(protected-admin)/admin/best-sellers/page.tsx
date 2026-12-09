import { db } from "@/lib/db"
import { createBestSellersService } from "@/lib/best-sellers"
import { createCategoryService } from "@/lib/catalog-taxonomy"
import { BestSellersAdminClient } from "./best-sellers-client"

export const dynamic = "force-dynamic"

export default async function AdminBestSellersPage() {
  const service = createBestSellersService(db)
  const categoryService = createCategoryService(db)

  const [initialData, categories] = await Promise.all([
    service.getAdminDashboardData(),
    categoryService.listCategories({
      activeOnly: false,
      includeProductCounts: false,
      includeOrphanProductCategories: true,
    }),
  ])

  return (
    <BestSellersAdminClient
      initialData={initialData}
      categories={categories.map((c) => ({ value: c.slug, label: c.name }))}
    />
  )
}
