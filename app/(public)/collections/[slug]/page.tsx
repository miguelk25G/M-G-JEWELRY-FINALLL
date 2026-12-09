import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { CollectionContent } from './collection-content'
import { db } from '@/lib/db'
import { defaultLocale, type Locale } from '@/i18n/config'
import {
  createBestSellersService,
  type ShowcaseHeadingType,
} from '@/lib/best-sellers'
import {
  createCategoryService,
  createCollectionService,
  slugifyCatalogSlug,
} from '@/lib/catalog-taxonomy'

export const dynamic = 'force-dynamic'

function getBestSellersCollectionMeta(headingType: ShowcaseHeadingType) {
  if (headingType === 'mg_picks') {
    return {
      name: 'M&G Picks',
      nameEs: 'Selección M&G',
      description: 'Featured pieces hand-selected by M&G Jewelry.',
      descriptionEs: 'Piezas destacadas elegidas personalmente por M&G Jewelry.',
    }
  }
  if (headingType === 'featured_fallback') {
    return {
      name: 'Featured Products',
      nameEs: 'Productos Destacados',
      description: 'Explore our curated fine jewelry collection.',
      descriptionEs: 'Explora nuestra colección curada de alta joyería.',
    }
  }
  if (headingType === 'hybrid') {
    return {
      name: 'Best Sellers',
      nameEs: 'Más Vendidos',
      description: 'M&G Picks and our top-selling customer favorites.',
      descriptionEs: 'Selección M&G y las piezas más vendidas por nuestros clientes.',
    }
  }
  return {
    name: 'Best Sellers',
    nameEs: 'Más Vendidos',
    description: 'Our most loved pieces, chosen by our customers.',
    descriptionEs: 'Nuestras piezas más amadas, elegidas por nuestros clientes.',
  }
}

type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const key = slugifyCatalogSlug(slug)

  if (key === 'best-sellers') {
    return {
      title: 'Best Sellers',
      description: 'Our most loved pieces, chosen by our customers.',
    }
  }

  const collectionService = createCollectionService(db)
  const categoryService = createCategoryService(db)

  const [collection, category] = await Promise.all([
    collectionService.getCollectionBySlug(key, { activeOnly: true }),
    categoryService.getCategoryBySlug(key, { activeOnly: true }),
  ])

  if (collection) {
    const ogImg = collection.bannerImage || collection.image
    const title = collection.subtitle
      ? `${collection.name} — ${collection.subtitle}`
      : collection.name
    return {
      title,
      description: collection.description || collection.tagline || `Explore ${collection.name} at M&G Jewelry.`,
      openGraph: {
        title,
        description: collection.description || collection.tagline || undefined,
        images: ogImg ? [ogImg] : undefined,
      },
    }
  }

  if (category) {
    return {
      title: category.name,
      description: category.description || `Browse ${category.name} at M&G Jewelry.`,
      openGraph: {
        title: category.name,
        description: category.description || undefined,
        images: category.image ? [category.image] : undefined,
      },
    }
  }

  return {
    title: 'Collection Not Found',
  }
}

export default async function CollectionPage({ params }: Props) {
  const { slug } = await params

  const cookieStore = await cookies()
  const locale = (cookieStore.get('locale')?.value || defaultLocale) as Locale

  const collectionKey = slugifyCatalogSlug(slug)
  const bestSellersService = createBestSellersService(db)
  const collectionService = createCollectionService(db)
  const categoryService = createCategoryService(db)

  const activeCategories = await categoryService.listCategories({
    activeOnly: true,
    includeProductCounts: false,
    includeOrphanProductCategories: false,
  })
  const categoryFilterOptions = activeCategories.map((c) => ({
    slug: c.slug,
    name: c.name,
    nameEs: c.nameEs,
  }))

  // 1. Shared single source of truth for /collections/best-sellers and Homepage
  if (collectionKey === 'best-sellers') {
    const selection = await bestSellersService.getStorefrontSelection()
    const meta = getBestSellersCollectionMeta(selection.headingType)

    return (
      <CollectionContent
        collection={{
          name: meta.name,
          nameEs: meta.nameEs,
          description: meta.description,
          descriptionEs: meta.descriptionEs,
          isEditorialCollection: false,
        }}
        products={selection.allProducts}
        availableCategories={categoryFilterOptions}
        locale={locale}
      />
    )
  }

  // 2. Check for an editorial Collection first (e.g. /collections/raices)
  const dbCollectionAnyStatus = await collectionService.getCollectionBySlug(collectionKey, {
    activeOnly: false,
    includeLegacy: false,
  })

  if (dbCollectionAnyStatus) {
    // Never expose inactive collections publicly
    if (!dbCollectionAnyStatus.isActive) {
      notFound()
    }

    const [normalizedCatalog, badgeMap] = await Promise.all([
      bestSellersService.loadNormalizedCatalogProducts(),
      bestSellersService.getProductBadgesMap(),
    ])

    const catalogMap = new Map(normalizedCatalog.map((p) => [p.id, p]))

    // Preserve display order from CollectionProduct and filter strictly to active published products
    const collectionProducts = dbCollectionAnyStatus.productIds
      .map((pid) => catalogMap.get(pid))
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.isActive && !p.slug.startsWith('deleted-')))
      .map((p) => {
        const showcaseBadge = badgeMap[p.id] || 'none'
        return {
          id: p.id,
          name: p.name,
          nameEs: p.nameEs,
          slug: p.slug,
          price: p.price,
          comparePrice: p.comparePrice,
          images: p.images,
          category: p.category,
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
      <CollectionContent
        collection={{
          name: dbCollectionAnyStatus.name,
          nameEs: dbCollectionAnyStatus.nameEs,
          subtitle: dbCollectionAnyStatus.subtitle,
          subtitleEs: dbCollectionAnyStatus.subtitleEs,
          tagline: dbCollectionAnyStatus.tagline,
          taglineEs: dbCollectionAnyStatus.taglineEs,
          description: dbCollectionAnyStatus.description,
          descriptionEs: dbCollectionAnyStatus.descriptionEs,
          image: dbCollectionAnyStatus.image,
          bannerImage: dbCollectionAnyStatus.bannerImage,
          primaryColor: dbCollectionAnyStatus.primaryColor,
          isEditorialCollection: true,
        }}
        products={collectionProducts}
        availableCategories={categoryFilterOptions}
        locale={locale}
      />
    )
  }

  // 3. Otherwise resolve as a traditional dynamic Category (e.g. /collections/bracelets or any admin-created category)
  const dbCategoryAnyStatus = await categoryService.getCategoryBySlug(collectionKey, {
    activeOnly: false,
  })

  if (!dbCategoryAnyStatus || !dbCategoryAnyStatus.isActive) {
    notFound()
  }

  const [normalizedCatalog, badgeMap] = await Promise.all([
    bestSellersService.loadNormalizedCatalogProducts(),
    bestSellersService.getProductBadgesMap(),
  ])

  const targetCategorySlug = dbCategoryAnyStatus.slug

  const matchingProducts = normalizedCatalog
    .filter(
      (p) =>
        p.isActive &&
        !p.slug.startsWith('deleted-') &&
        slugifyCatalogSlug(p.category) === targetCategorySlug
    )
    .map((p) => {
      const showcaseBadge = badgeMap[p.id] || 'none'
      return {
        id: p.id,
        name: p.name,
        nameEs: p.nameEs,
        slug: p.slug,
        price: p.price,
        comparePrice: p.comparePrice,
        images: p.images,
        category: p.category,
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
    <CollectionContent
      collection={{
        name: dbCategoryAnyStatus.name,
        nameEs: dbCategoryAnyStatus.nameEs,
        description: dbCategoryAnyStatus.description,
        descriptionEs: dbCategoryAnyStatus.descriptionEs,
        image: dbCategoryAnyStatus.image,
        isEditorialCollection: false,
      }}
      products={matchingProducts}
      availableCategories={categoryFilterOptions}
      hideCategoryFilter={true}
      locale={locale}
    />
  )
}
