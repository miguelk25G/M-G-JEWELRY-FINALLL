'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslation } from '@/i18n/locale-context'
import type { CollectionSummary } from '@/lib/catalog-taxonomy'

export function FeaturedCollections({ collections }: { collections: CollectionSummary[] }) {
  const { t, locale } = useTranslation()

  if (!collections || collections.length === 0) {
    return null
  }

  const getLocalized = (en?: string | null, es?: string | null) =>
    locale === 'es' ? es || en || '' : en || es || ''

  const formatPieceCount = (count: number) =>
    `${count} ${count === 1 ? t('featured.piece') : t('featured.pieces')}`

  return (
    <section className="py-16 lg:py-24 border-b border-border/50">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        {/* Section Header */}
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-serif text-3xl font-bold text-foreground lg:text-4xl">
              {t('featured.collectionsTitle')}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              {t('featured.collectionsSubtitle')}
            </p>
          </div>
          <Link
            href="/collections"
            className="group hidden items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:flex"
          >
            {t('featured.viewAll')}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>

        {/* Single Spotlight Editorial Feature vs Multi-Collection Grid */}
        {collections.length === 1 ? (
          (() => {
            const col = collections[0]
            const accent = col.primaryColor || '#064E3B'
            const title = getLocalized(col.name, col.nameEs)
            const subtitle = getLocalized(col.subtitle, col.subtitleEs)
            const tagline = getLocalized(col.tagline, col.taglineEs)
            const description = getLocalized(col.description, col.descriptionEs)
            const heroMedia = col.bannerImage || col.image

            return (
              <Link
                href={`/collections/${col.slug}`}
                className="group relative mt-10 block overflow-hidden rounded-2xl border bg-card transition-all duration-500 hover:shadow-2xl"
                style={{ borderColor: `${accent}66` }}
              >
                <div className="relative min-h-[360px] sm:min-h-[420px] lg:aspect-[16/7] w-full overflow-hidden">
                  {heroMedia ? (
                    <Image
                      src={heroMedia}
                      alt={title}
                      fill
                      className="object-cover transition-transform duration-700 group-hover:scale-105"
                      sizes="(max-width: 1280px) 100vw, 1280px"
                    />
                  ) : (
                    <div
                      className="absolute inset-0"
                      style={{
                        background: `radial-gradient(circle at 75% 35%, ${accent}cc 0%, #09090b 75%)`,
                      }}
                    />
                  )}

                  {/* Luxury scrim preserving text legibility with subtle collection color tint */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(95deg, rgba(10,10,12,0.92) 0%, rgba(10,10,12,0.72) 48%, ${accent}33 100%)`,
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-transparent lg:hidden" />

                  <div className="relative z-10 flex h-full flex-col justify-end p-6 sm:p-10 lg:max-w-2xl lg:justify-center lg:p-14">
                    {subtitle && (
                      <div className="mb-3 inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-foreground backdrop-blur-sm"
                        style={{
                          borderColor: `${accent}99`,
                          backgroundColor: `${accent}33`,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: accent }}
                        />
                        {subtitle}
                      </div>
                    )}

                    <h3 className="font-serif text-4xl font-bold tracking-wide text-foreground sm:text-5xl lg:text-6xl">
                      {title}
                    </h3>

                    {tagline && (
                      <p className="mt-3 font-serif text-lg italic text-foreground/90 sm:text-xl">
                        {tagline}
                      </p>
                    )}

                    {description && (
                      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base line-clamp-3">
                        {description}
                      </p>
                    )}

                    <div className="mt-6 flex flex-wrap items-center gap-4">
                      <Button
                        size="lg"
                        className="gap-2 text-white border transition-opacity group-hover:opacity-95"
                        style={{
                          backgroundColor: accent,
                          borderColor: `${accent}`,
                        }}
                      >
                        {t('featured.exploreCollection')}
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                      </Button>
                      {col.activeProductCount > 0 && (
                        <span className="text-xs font-medium uppercase tracking-widest text-foreground/75">
                          {formatPieceCount(col.activeProductCount)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            )
          })()
        ) : (
          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {collections.map((col) => {
              const accent = col.primaryColor || '#064E3B'
              const title = getLocalized(col.name, col.nameEs)
              const subtitle = getLocalized(col.subtitle, col.subtitleEs)
              const tagline = getLocalized(col.tagline, col.taglineEs)
              const description = getLocalized(col.description, col.descriptionEs)
              const cardMedia = col.image || col.bannerImage

              return (
                <Link
                  key={col.id}
                  href={`/collections/${col.slug}`}
                  className="group relative aspect-[4/5] overflow-hidden rounded-xl border bg-secondary transition-all duration-500"
                  style={{ borderColor: `${accent}55` }}
                >
                  {cardMedia ? (
                    <Image
                      src={cardMedia}
                      alt={title}
                      fill
                      className="object-cover transition-transform duration-700 group-hover:scale-105"
                      sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  ) : (
                    <div
                      className="absolute inset-0"
                      style={{
                        background: `radial-gradient(circle at 50% 30%, ${accent}cc 0%, #09090b 80%)`,
                      }}
                    />
                  )}
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(to top, rgba(10,10,12,0.95) 0%, rgba(10,10,12,0.45) 50%, ${accent}22 100%)`,
                    }}
                  />
                  <div className="absolute bottom-0 left-0 right-0 p-6">
                    {subtitle && (
                      <span
                        className="mb-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-widest text-foreground"
                        style={{
                          borderColor: `${accent}99`,
                          backgroundColor: `${accent}33`,
                        }}
                      >
                        {subtitle}
                      </span>
                    )}
                    <h3 className="font-serif text-2xl font-semibold text-foreground">
                      {title}
                    </h3>
                    {tagline && (
                      <p className="mt-1 font-serif text-sm italic text-foreground/85">
                        {tagline}
                      </p>
                    )}
                    {description && (
                      <p className="mt-2 text-sm text-muted-foreground line-clamp-2">
                        {description}
                      </p>
                    )}
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        {formatPieceCount(col.activeProductCount)}
                      </span>
                      <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                        {t('featured.exploreCollection')}
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                      </span>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
