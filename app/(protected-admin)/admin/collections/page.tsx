import { db } from "@/lib/db"
import { createCollectionService } from "@/lib/catalog-taxonomy"
import { formatCategoryLabel, parseImagesList } from "@/lib/inventory"
import { CollectionsClient, type CollectionProductOption } from "./collections-client"

export const dynamic = "force-dynamic"

export default async function AdminCollectionsPage() {
  const collectionService = createCollectionService(db)

  const [collections, dbProducts] = await Promise.all([
    collectionService.listCollections({ activeOnly: false, includeLegacy: false }),
    db.product.findMany({
      where: { NOT: { slug: { startsWith: "deleted-" } } },
      orderBy: [{ name: "asc" }],
      select: {
        id: true,
        name: true,
        nameEs: true,
        slug: true,
        category: true,
        price: true,
        images: true,
        isActive: true,
      },
    }),
  ])

  const productOptions: CollectionProductOption[] = dbProducts.map((p) => {
    const imgs = parseImagesList(p.images)
    return {
      id: p.id,
      name: p.name,
      nameEs: p.nameEs || "",
      slug: p.slug,
      category: p.category,
      categoryLabel: formatCategoryLabel(p.category),
      price: p.price,
      image: imgs[0] || "/placeholder.svg",
      isActive: Boolean(p.isActive),
    }
  })

  return <CollectionsClient collections={collections} allProducts={productOptions} />
}
