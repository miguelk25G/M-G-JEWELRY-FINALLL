import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ProductDetail } from './product-detail'
import { db } from '@/lib/db'
import { createAdminProductService } from '@/lib/admin-products'
import { createBestSellersService } from '@/lib/best-sellers'
import { createCollectionService } from '@/lib/catalog-taxonomy'
import { normalizeVariantSkusMap, resolveRealProductSku } from '@/lib/inventory'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const product = await db.product.findUnique({ where: { slug } })

  if (!product || !product.isActive) {
    return {
      title: 'Product Not Found',
    }
  }

  let imageUrl = ''
  try {
    imageUrl = JSON.parse(product.images)[0]
  } catch {
    imageUrl = product.images
  }

  return {
    title: product.name,
    description: product.description,
    openGraph: {
      title: product.name,
      description: product.description,
      images: [imageUrl],
    },
  }
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params
  let product = await db.product.findUnique({ where: { slug } })

  const productService = createAdminProductService(db)
  const metaStore = await productService.getCatalogMetadata()

  // Fallback: if accessed by custom SKU or variant SKU, resolve matching active non-deleted product
  if (!product) {
    const lowerSlug = slug.toLowerCase()
    const matchedProductIds = Object.entries(metaStore.products)
      .filter(([, meta]) => {
        if (meta?.deletedAt) return false
        if (meta?.sku && meta.sku.toLowerCase() === lowerSlug) return true
        if (Array.isArray(meta?.variants)) {
          return meta.variants.some((v) => v?.sku && v.sku.toLowerCase() === lowerSlug)
        }
        return false
      })
      .map(([id]) => id)
    if (matchedProductIds.length > 0) {
      product = await db.product.findFirst({
        where: {
          id: { in: matchedProductIds },
          isActive: true,
          NOT: { slug: { startsWith: "deleted-" } },
        },
      })
    }
  }

  if (!product || !product.isActive || product.slug.startsWith('deleted-')) {
    notFound()
  }

  const prodMeta = metaStore.products[product.id] || {}
  const lowStockThreshold = prodMeta.lowStockThreshold ?? metaStore.lowStockThreshold
  const { hasVariants, variantType, variants } = await productService.getProductVariants(
    product.id,
    metaStore
  )

  const bestSellersService = createBestSellersService(db)
  const collectionService = createCollectionService(db)

  // Get related products (same category, excluding current), storefront badge map, and active collections
  const [relatedDbProducts, badgeMap, productCollectionsMap] = await Promise.all([
    db.product.findMany({
      where: {
        category: { equals: product.category, mode: 'insensitive' },
        id: { not: product.id },
        isActive: true,
      },
      take: 4,
    }),
    bestSellersService.getProductBadgesMap(),
    collectionService.getProductCollectionsMap([product.id], { activeOnly: true }),
  ])

  const productBadge = badgeMap[product.id] || 'none'
  const activeProductCollections = productCollectionsMap[product.id] || []

  // Format products
  const formattedProduct = {
    ...product,
    nameEs: product.nameEs || product.name,
    descriptionEs: product.descriptionEs || product.description,
    karat: prodMeta.material || product.karat || '',
    metalType: prodMeta.metalColor || product.metalType || 'Yellow Gold',
    sku: resolveRealProductSku(prodMeta.sku, product.slug),
    variantSkus: normalizeVariantSkusMap(prodMeta.variantSkus, product.slug),
    lengths: prodMeta.lengths || [],
    variations: prodMeta.variations || [],
    lowStockThreshold,
    sizes: product.sizes,
    hasVariants,
    variantType,
    variants,
    collections: activeProductCollections,
    showcaseBadge: productBadge,
    isBestSeller: productBadge === 'best_seller',
  }

  const formattedRelated = relatedDbProducts.map((p) => {
    const relMeta = metaStore.products[p.id] || {}
    const relBadge = badgeMap[p.id] || 'none'
    return {
      ...p,
      nameEs: p.nameEs || p.name,
      karat: relMeta.material || p.karat || '',
      metalType: relMeta.metalColor || p.metalType,
      showcaseBadge: relBadge,
      isBestSeller: relBadge === 'best_seller',
    }
  })

  return (
    <ProductDetail
      product={formattedProduct as any}
      relatedProducts={formattedRelated as any}
    />
  )
}
