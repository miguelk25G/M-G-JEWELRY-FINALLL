import React from "react"
import { Header, type NavCategoryItem, type NavCollectionItem } from '@/components/layout/header'
import { Footer } from '@/components/layout/footer'
import { MessageCircle } from 'lucide-react'
import { BrandConfig } from '@/lib/config/brand'
import { PublicAnalyticsBridge } from '@/components/analytics/public-analytics-bridge'
import { CookieConsentBanner } from '@/components/analytics/cookie-consent-banner'
import { isGaEnabledForEnvironment, resolveGaMeasurementId } from '@/lib/analytics/config'
import { db } from '@/lib/db'
import {
  DEFAULT_BASELINE_CATEGORIES,
  createCategoryService,
  createCollectionService,
} from '@/lib/catalog-taxonomy'

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const waLink = `https://wa.me/${BrandConfig.CONTACT.whatsappNumber.replace(/\+/g, '')}`
  const gaEnabled = isGaEnabledForEnvironment()
  const gaMeasurementId = resolveGaMeasurementId()

  let navCategories: NavCategoryItem[] = DEFAULT_BASELINE_CATEGORIES.map((c) => ({
    slug: c.slug,
    name: c.name,
    nameEs: c.nameEs,
  }))
  let navCollections: NavCollectionItem[] = []

  try {
    const categoryService = createCategoryService(db)
    const collectionService = createCollectionService(db)
    const [dbCategories, dbCollections] = await Promise.all([
      categoryService.listCategories({
        activeOnly: true,
        includeProductCounts: false,
        includeOrphanProductCategories: false,
      }),
      collectionService.listCollections({
        activeOnly: true,
        includeLegacy: false,
      }),
    ])

    if (dbCategories.length > 0) {
      navCategories = dbCategories.map((c) => ({
        slug: c.slug,
        name: c.name,
        nameEs: c.nameEs,
      }))
    }

    navCollections = dbCollections.map((c) => ({
      slug: c.slug,
      name: c.name,
      nameEs: c.nameEs,
      subtitle: c.subtitle,
      subtitleEs: c.subtitleEs,
      primaryColor: c.primaryColor,
    }))
  } catch {
    // Graceful fallback when DB is unreachable during static error rendering
  }

  return (
    <div className="flex min-h-screen flex-col relative">
      {gaEnabled && <PublicAnalyticsBridge measurementId={gaMeasurementId} />}
      <Header categories={navCategories} collections={navCollections} />
      <main className="flex-1">{children}</main>
      <Footer categories={navCategories} collections={navCollections} />
      {gaEnabled && <CookieConsentBanner />}

      {/* Mobile-only Floating WhatsApp */}
      <a
        href={waLink}
        target="_blank"
        rel="noopener noreferrer"
        className="md:hidden fixed bottom-6 right-6 z-50 bg-[#25D366] text-white p-4 rounded-full shadow-lg shadow-black/20 flex items-center justify-center hover:scale-110 transition-transform"
        aria-label="Contact us on WhatsApp"
      >
        <MessageCircle className="w-6 h-6" />
      </a>
    </div>
  )
}
