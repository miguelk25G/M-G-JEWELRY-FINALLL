'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { SlidersHorizontal, Grid3X3, LayoutGrid, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Badge } from '@/components/ui/badge'
import { ProductCard } from '@/components/product/product-card'
import { useTranslation } from '@/i18n/locale-context'
import { cn } from '@/lib/utils'
import { formatCategoryLabel } from '@/lib/inventory'
import { formatGemstoneDisplay, getCanonicalStoneFilterKey } from '@/lib/gemstones'
import type { ProductShowcaseBadge } from '@/lib/best-sellers'

interface Product {
  id: string
  name: string
  nameEs: string | null
  slug: string
  price: number
  comparePrice: number | null
  images: string
  category: string
  metalType: string
  karat: string | null
  stoneType: string
  isBestSeller: boolean
  isFeatured?: boolean
  showcaseBadge?: ProductShowcaseBadge
  inventoryQty: number
  sizes?: string | null
  hasVariants?: boolean
  createdAt?: string
}

interface CategoryFilterOption {
  slug: string
  name: string
  nameEs?: string
}

interface CollectionContentProps {
  collection: {
    name: string
    nameEs?: string
    subtitle?: string
    subtitleEs?: string
    tagline?: string
    taglineEs?: string
    description: string
    descriptionEs?: string
    image?: string | null
    bannerImage?: string | null
    primaryColor?: string | null
    isEditorialCollection?: boolean
  }
  products: Product[]
  availableCategories?: CategoryFilterOption[]
  hideCategoryFilter?: boolean
  locale?: string
}

const metalTypes = ['all', 'gold', 'silver', 'platinum']

export function CollectionContent({
  collection,
  products,
  availableCategories = [],
  hideCategoryFilter = false,
}: CollectionContentProps) {
  const { t, locale } = useTranslation()
  const [gridSize, setGridSize] = useState<'small' | 'large'>('large')
  const [sortBy, setSortBy] = useState('featured')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterMetal, setFilterMetal] = useState('all')
  const [filterStone, setFilterStone] = useState('all')

  const sortOptions = [
    { value: 'featured', label: t('search.sortOptions.featured') },
    { value: 'newest', label: t('search.sortOptions.newest') },
    { value: 'price-asc', label: t('search.sortOptions.priceAsc') },
    { value: 'price-desc', label: t('search.sortOptions.priceDesc') },
  ]

  const displayName =
    locale === 'es' ? collection.nameEs || collection.name : collection.name
  const displaySubtitle =
    locale === 'es' ? collection.subtitleEs || collection.subtitle : collection.subtitle
  const displayTagline =
    locale === 'es' ? collection.taglineEs || collection.tagline : collection.tagline
  const displayDescription =
    locale === 'es'
      ? collection.descriptionEs || collection.description
      : collection.description

  // Build dynamic category filter options strictly from DB categories and actual products in view
  const categoryOptions = useMemo(() => {
    const labelMap = new Map<string, string>()
    for (const c of availableCategories) {
      labelMap.set(c.slug.toLowerCase(), locale === 'es' ? c.nameEs || c.name : c.name)
    }

    const slugsInProducts = Array.from(
      new Set(products.map((p) => (p.category || '').toLowerCase().trim()).filter(Boolean))
    )

    const sourceSlugs =
      collection.isEditorialCollection && slugsInProducts.length > 0
        ? slugsInProducts
        : Array.from(new Set([...availableCategories.map((c) => c.slug.toLowerCase()), ...slugsInProducts]))

    return [
      { value: 'all', label: t('common.all') },
      ...sourceSlugs.map((slug) => ({
        value: slug,
        label: labelMap.get(slug) || formatCategoryLabel(slug),
      })),
    ]
  }, [availableCategories, products, collection.isEditorialCollection, locale, t])

  const showCategoryFilter = !hideCategoryFilter && categoryOptions.length > 2

  const stoneOptions = useMemo(() => {
    const map = new Map<string, string>()
    let hasNoStone = false
    for (const p of products) {
      const key = getCanonicalStoneFilterKey(p.stoneType)
      if (key === 'none') {
        hasNoStone = true
        continue
      }
      if (!map.has(key)) {
        const display = formatGemstoneDisplay(p.stoneType, locale)
        if (display) map.set(key, display)
      }
    }
    const opts = [
      { value: 'all', label: t('common.all') },
      ...Array.from(map.entries()).map(([value, label]) => ({ value, label })),
    ]
    if (hasNoStone) {
      opts.push({
        value: 'none',
        label: locale === 'es' ? 'Sin piedra' : 'No Stone',
      })
    }
    return opts
  }, [products, locale, t])

  // Filter products
  let filteredProducts = [...products]

  if (filterCategory !== 'all') {
    filteredProducts = filteredProducts.filter(
      (p) => (p.category || '').toLowerCase() === filterCategory.toLowerCase()
    )
  }
  if (filterMetal !== 'all') {
    filteredProducts = filteredProducts.filter((p) =>
      (p.metalType || '').toLowerCase().includes(filterMetal.toLowerCase())
    )
  }
  if (filterStone !== 'all') {
    filteredProducts = filteredProducts.filter(
      (p) => getCanonicalStoneFilterKey(p.stoneType) === filterStone.toLowerCase()
    )
  }

  // Sort products (default 'featured' preserves curated Collection / M&G Picks order)
  if (sortBy === 'price-asc') {
    filteredProducts.sort((a, b) => a.price - b.price)
  } else if (sortBy === 'price-desc') {
    filteredProducts.sort((a, b) => b.price - a.price)
  } else if (sortBy === 'newest') {
    filteredProducts.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0
      return timeB - timeA
    })
  }

  const activeFiltersCount = [filterCategory, filterMetal, filterStone].filter(
    (f) => f !== 'all'
  ).length

  const clearFilters = () => {
    setFilterCategory('all')
    setFilterMetal('all')
    setFilterStone('all')
  }

  const accent = collection.primaryColor || '#064E3B'
  const heroImage = collection.bannerImage || collection.image

  return (
    <div className="pb-16">
      {/* Editorial Collection Hero Banner (e.g. RAÍCES — The Emerald Drop) */}
      {collection.isEditorialCollection ? (
        <section
          className="relative w-full overflow-hidden border-b"
          style={{ borderColor: `${accent}55` }}
        >
          <div className="relative min-h-[340px] sm:min-h-[420px] lg:min-h-[480px] w-full flex items-end">
            {heroImage ? (
              <Image
                src={heroImage}
                alt={displayName}
                fill
                priority
                className="object-cover"
                sizes="100vw"
              />
            ) : (
              <div
                className="absolute inset-0"
                style={{
                  background: `radial-gradient(circle at 75% 25%, ${accent}d9 0%, #09090b 75%)`,
                }}
              />
            )}

            {/* Refined dark luxury overlay tinted with collection's primary color */}
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(105deg, rgba(10,10,12,0.92) 0%, rgba(10,10,12,0.68) 52%, ${accent}38 100%)`,
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/35 to-transparent" />

            <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-12 sm:py-16 lg:px-8 lg:py-20">
              <Link
                href="/collections"
                className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-widest text-foreground/75 transition-colors hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t('nav.collections')}
              </Link>

              <div className="max-w-3xl space-y-3">
                {displaySubtitle && (
                  <div
                    className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium uppercase tracking-[0.2em] text-foreground backdrop-blur-sm"
                    style={{
                      borderColor: `${accent}aa`,
                      backgroundColor: `${accent}33`,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: accent }}
                    />
                    {displaySubtitle}
                  </div>
                )}

                <h1 className="font-serif text-4xl font-bold tracking-wide text-foreground sm:text-5xl lg:text-6xl">
                  {displayName}
                </h1>

                {displayTagline && (
                  <p className="font-serif text-xl italic text-foreground/90 sm:text-2xl">
                    {displayTagline}
                  </p>
                )}

                {displayDescription && (
                  <p className="max-w-2xl pt-1 text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {displayDescription}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <div className="mx-auto max-w-7xl px-4 pt-8 lg:px-8 lg:pt-12">
        {/* Standard Category / Best Sellers Header */}
        {!collection.isEditorialCollection && (
          <div className="mb-8">
            <h1 className="font-serif text-3xl font-bold text-foreground lg:text-4xl">
              {displayName}
            </h1>
            {displayDescription && (
              <p className="mt-2 text-muted-foreground">{displayDescription}</p>
            )}
          </div>
        )}

        {/* Filters Bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-center gap-2">
            {/* Mobile Filter Button */}
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 lg:hidden bg-transparent">
                  <SlidersHorizontal className="h-4 w-4" />
                  {t('search.filters')}
                  {activeFiltersCount > 0 && (
                    <Badge variant="secondary" className="ml-1 h-5 w-5 rounded-full p-0">
                      {activeFiltersCount}
                    </Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 bg-background">
                <SheetHeader>
                  <SheetTitle>{t('search.filters')}</SheetTitle>
                </SheetHeader>
                <div className="mt-6 space-y-6">
                  {showCategoryFilter && (
                    <FilterGroup
                      label={t('search.category')}
                      options={categoryOptions}
                      value={filterCategory}
                      onChange={setFilterCategory}
                    />
                  )}
                  <FilterGroup
                    label={t('search.metal')}
                    options={metalTypes.map((m) => ({
                      value: m,
                      label: m === 'all' ? t('common.all') : formatCategoryLabel(m),
                    }))}
                    value={filterMetal}
                    onChange={setFilterMetal}
                  />
                  <FilterGroup
                    label={t('search.stone')}
                    options={stoneOptions}
                    value={filterStone}
                    onChange={setFilterStone}
                  />
                  {activeFiltersCount > 0 && (
                    <Button variant="outline" className="w-full bg-transparent" onClick={clearFilters}>
                      {t('search.clearFilters')}
                    </Button>
                  )}
                </div>
              </SheetContent>
            </Sheet>

            {/* Desktop Filters */}
            <div className="hidden items-center gap-2 lg:flex">
              {showCategoryFilter && (
                <Select value={filterCategory} onValueChange={setFilterCategory}>
                  <SelectTrigger className="w-36 bg-transparent">
                    <SelectValue placeholder={t('search.category')} />
                  </SelectTrigger>
                  <SelectContent className="bg-background">
                    {categoryOptions.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value}>
                        {cat.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Select value={filterMetal} onValueChange={setFilterMetal}>
                <SelectTrigger className="w-32 bg-transparent">
                  <SelectValue placeholder={t('search.metal')} />
                </SelectTrigger>
                <SelectContent className="bg-background">
                  {metalTypes.map((metal) => (
                    <SelectItem key={metal} value={metal}>
                      {metal === 'all' ? t('common.all') : formatCategoryLabel(metal)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {activeFiltersCount > 0 && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  {t('search.clearFilters')}
                </Button>
              )}
            </div>

            <span className="text-sm text-muted-foreground">
              {t('search.results', { count: filteredProducts.length })}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Sort */}
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="w-40 bg-transparent">
                <SelectValue placeholder={t('search.sortBy')} />
              </SelectTrigger>
              <SelectContent className="bg-background">
                {sortOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Grid Toggle */}
            <div className="hidden items-center gap-1 lg:flex">
              <Button
                variant="ghost"
                size="icon"
                className={cn(gridSize === 'large' && 'bg-secondary')}
                onClick={() => setGridSize('large')}
              >
                <LayoutGrid className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className={cn(gridSize === 'small' && 'bg-secondary')}
                onClick={() => setGridSize('small')}
              >
                <Grid3X3 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Products Grid */}
        {filteredProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-lg font-medium text-foreground">{t('search.noResults')}</p>
            <p className="mt-2 text-muted-foreground">
              {activeFiltersCount > 0
                ? t('search.noResultsMessage')
                : locale === 'es'
                ? 'Nuevas piezas estarán disponibles próximamente.'
                : 'New pieces will be unveiled soon.'}
            </p>
            {activeFiltersCount > 0 ? (
              <Button variant="outline" className="mt-4 bg-transparent" onClick={clearFilters}>
                {t('search.clearFilters')}
              </Button>
            ) : (
              <Button variant="outline" className="mt-4 bg-transparent" asChild>
                <Link href="/collections">{t('featured.allCollections')}</Link>
              </Button>
            )}
          </div>
        ) : (
          <div
            className={cn(
              'grid gap-6',
              gridSize === 'large'
                ? 'grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
            )}
          >
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function FilterGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Array<{ value: string; label: string }>
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div>
      <h4 className="mb-3 text-sm font-medium text-foreground">{label}</h4>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Badge
            key={option.value}
            variant={value === option.value ? 'default' : 'outline'}
            className="cursor-pointer"
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </Badge>
        ))}
      </div>
    </div>
  )
}
