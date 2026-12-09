import type { Metadata } from 'next'
import { SearchContent } from './search-content'
import { db } from '@/lib/db'
import { createBestSellersService } from '@/lib/best-sellers'
import { createCategoryService, createCollectionService } from '@/lib/catalog-taxonomy'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Search',
  description: 'Search our jewelry collection.',
}

export default async function SearchPage() {
  const bestSellersService = createBestSellersService(db)
  const categoryService = createCategoryService(db)
  const collectionService = createCollectionService(db)

  const [catalogProducts, badgeMap, activeCategories, productCollectionsMap] = await Promise.all([
    bestSellersService.loadNormalizedCatalogProducts(),
    bestSellersService.getProductBadgesMap(),
    categoryService.listCategories({
      activeOnly: true,
      includeProductCounts: false,
      includeOrphanProductCategories: false,
    }),
    collectionService.getProductCollectionsMap(undefined, { activeOnly: true }),
  ])

  const mappedProducts = catalogProducts
    .filter((p) => p.isActive)
    .map((p) => {
      const showcaseBadge = badgeMap[p.id] || 'none'
      const productCols = productCollectionsMap[p.id] || []
      return {
        id: p.id,
        name: p.name,
        nameEs: p.nameEs,
        slug: p.slug,
        price: p.price,
        comparePrice: p.comparePrice,
        images: p.images,
        category: p.category,
        collectionNames: productCols.map((c) => `${c.name} ${c.nameEs} ${c.slug}`).join(' '),
        metalType: p.metalType,
        karat: p.karat,
        stoneType: p.stoneType,
        isBestSeller: showcaseBadge === 'best_seller',
        isFeatured: p.isFeatured,
        showcaseBadge,
        inventoryQty: p.inventoryQty,
        sizes: p.sizes,
        hasVariants: p.hasVariants,
        createdAt: p.createdAt.toISOString(),
      }
    })

  return (
    <SearchContent
      allProducts={mappedProducts as any}
      categories={activeCategories.map((c) => ({
        slug: c.slug,
        name: c.name,
        nameEs: c.nameEs,
      }))}
    />
  )
}
