import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { db } from '@/lib/db'
import { cookies } from 'next/headers'
import { getMessages } from '@/i18n/get-messages'
import { defaultLocale, type Locale } from '@/i18n/config'
import { createCategoryService, createCollectionService } from '@/lib/catalog-taxonomy'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Collections',
  description: 'Browse our curated collections and fine jewelry categories.',
}

export default async function CollectionsPage() {
  const cookieStore = await cookies()
  const locale = (cookieStore.get('locale')?.value || defaultLocale) as Locale
  const messages = await getMessages(locale)

  const collectionService = createCollectionService(db)
  const categoryService = createCategoryService(db)

  const [activeCollections, activeCategories] = await Promise.all([
    collectionService.listCollections({ activeOnly: true, includeLegacy: false }),
    categoryService.listCategories({
      activeOnly: true,
      includeProductCounts: true,
      includeOrphanProductCategories: false,
    }),
  ])

  const formatPieces = (count: number) =>
    locale === 'es'
      ? `${count} ${count === 1 ? 'pieza' : 'piezas'}`
      : `${count} ${count === 1 ? 'piece' : 'pieces'}`

  return (
    <div className="py-12 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 lg:px-8 space-y-16">
        {/* Page Header */}
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="font-serif text-4xl font-bold text-foreground lg:text-5xl">
            {messages.nav.collections}
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">
            {locale === 'es'
              ? 'Explora nuestras colecciones exclusivas y categorías de alta joyería'
              : 'Explore our curated signature drops and fine jewelry categories'}
          </p>
        </div>

        {/* Active Curated Collections (e.g. RAÍCES) */}
        {activeCollections.length > 0 && (
          <section>
            <div className="mb-8 flex items-end justify-between">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-foreground lg:text-3xl">
                  {locale === 'es' ? 'Colecciones Curadas' : 'Curated Collections'}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {locale === 'es'
                    ? 'Ediciones y cápsulas diseñadas con identidad propia'
                    : 'Signature drops and themed stories crafted to endure'}
                </p>
              </div>
            </div>

            <div
              className={
                activeCollections.length === 1
                  ? 'grid gap-6'
                  : 'grid gap-6 sm:grid-cols-2 lg:grid-cols-3'
              }
            >
              {activeCollections.map((collection) => {
                const accent = collection.primaryColor || '#064E3B'
                const title =
                  locale === 'es' && collection.nameEs ? collection.nameEs : collection.name
                const subtitle =
                  locale === 'es' && collection.subtitleEs
                    ? collection.subtitleEs
                    : collection.subtitle
                const tagline =
                  locale === 'es' && collection.taglineEs
                    ? collection.taglineEs
                    : collection.tagline
                const description =
                  locale === 'es' && collection.descriptionEs
                    ? collection.descriptionEs
                    : collection.description
                const isSingle = activeCollections.length === 1
                const displayMedia = isSingle
                  ? collection.bannerImage || collection.image
                  : collection.image || collection.bannerImage

                return (
                  <Link
                    key={collection.id}
                    href={`/collections/${collection.slug}`}
                    className={`group relative overflow-hidden rounded-2xl border bg-secondary transition-all duration-500 ${
                      isSingle ? 'aspect-[16/9] lg:aspect-[16/7]' : 'aspect-[4/5]'
                    }`}
                    style={{ borderColor: `${accent}66` }}
                  >
                    {displayMedia ? (
                      <Image
                        src={displayMedia}
                        alt={title}
                        fill
                        className="object-cover transition-transform duration-700 group-hover:scale-105"
                        sizes={
                          isSingle
                            ? '(max-width: 1280px) 100vw, 1280px'
                            : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
                        }
                      />
                    ) : (
                      <div
                        className="absolute inset-0"
                        style={{
                          background: `radial-gradient(circle at 70% 30%, ${accent}cc 0%, #09090b 80%)`,
                        }}
                      />
                    )}
                    <div
                      className="absolute inset-0"
                      style={{
                        background: `linear-gradient(to top, rgba(10,10,12,0.95) 0%, rgba(10,10,12,0.45) 55%, ${accent}22 100%)`,
                      }}
                    />
                    <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8">
                      {subtitle && (
                        <span
                          className="mb-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-medium uppercase tracking-[0.18em] text-foreground backdrop-blur-sm"
                          style={{
                            borderColor: `${accent}99`,
                            backgroundColor: `${accent}33`,
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: accent }}
                          />
                          {subtitle}
                        </span>
                      )}
                      <h3 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
                        {title}
                      </h3>
                      {tagline && (
                        <p className="mt-1 font-serif text-base italic text-foreground/90">
                          {tagline}
                        </p>
                      )}
                      {description && (
                        <p className="mt-2 max-w-2xl text-sm text-muted-foreground line-clamp-2">
                          {description}
                        </p>
                      )}
                      <div className="mt-4 flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          {formatPieces(collection.activeProductCount)}
                        </span>
                        <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                          {locale === 'es' ? 'Ver Colección' : 'View Collection'}
                          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                        </span>
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        )}

        {/* Shop by Category */}
        <section>
          <div className="mb-8">
            <h2 className="font-serif text-2xl font-semibold text-foreground lg:text-3xl">
              {locale === 'es' ? 'Comprar por Categoría' : 'Shop by Category'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {locale === 'es'
                ? 'Explora cada tipo de pieza en nuestro catálogo'
                : 'Browse our fine jewelry catalog by piece type'}
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {activeCategories.map((category) => (
              <Link
                key={category.slug}
                href={`/collections/${category.slug}`}
                className="group relative aspect-[4/5] overflow-hidden rounded-xl bg-secondary"
              >
                <Image
                  src={category.image || '/placeholder.svg'}
                  alt={locale === 'es' ? category.nameEs || category.name : category.name}
                  fill
                  className="object-cover transition-transform duration-700 group-hover:scale-105"
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-background/95 via-background/40 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-6">
                  <h3 className="font-serif text-2xl font-semibold text-foreground">
                    {locale === 'es' && category.nameEs ? category.nameEs : category.name}
                  </h3>
                  {category.description && (
                    <p className="mt-2 text-sm text-muted-foreground line-clamp-2">
                      {locale === 'es' && category.descriptionEs
                        ? category.descriptionEs
                        : category.description}
                    </p>
                  )}
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      {formatPieces(category.activeProductCount)}
                    </span>
                    <span className="flex items-center gap-1 text-sm font-medium text-foreground">
                      {locale === 'es' ? 'Ver Piezas' : 'Shop Category'}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
