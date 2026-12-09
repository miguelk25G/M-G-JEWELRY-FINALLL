import { HeroSection } from '@/components/home/hero-section'
import { FeaturedCollections } from '@/components/home/featured-collections'
import { FeaturedCategories } from '@/components/home/featured-categories'
import { BestSellersSection } from '@/components/home/best-sellers-section'
import { WhiteGloveSection } from '@/components/home/white-glove-section'
import { EducationSection } from '@/components/home/education-section'
import { TrustSection } from '@/components/home/trust-section'
import { WhyMgSection } from '@/components/home/why-mg-section'
import { db } from '@/lib/db'
import { createBestSellersService } from '@/lib/best-sellers'
import { createCategoryService, createCollectionService } from '@/lib/catalog-taxonomy'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const bestSellersService = createBestSellersService(db)
  const categoryService = createCategoryService(db)
  const collectionService = createCollectionService(db)

  const [bestSellersSelection, featuredCollections, allActiveCategories] = await Promise.all([
    bestSellersService.getStorefrontSelection(),
    collectionService.listCollections({
      activeOnly: true,
      featuredOnly: true,
      includeLegacy: false,
    }),
    categoryService.listCategories({
      activeOnly: true,
      includeProductCounts: false,
      includeOrphanProductCategories: false,
    }),
  ])

  const explicitlyFeaturedCategories = allActiveCategories.filter((c) => c.isFeatured)
  const homepageCategories = (
    explicitlyFeaturedCategories.length > 0 ? explicitlyFeaturedCategories : allActiveCategories
  ).slice(0, 6)

  return (
    <>
      <HeroSection />
      {featuredCollections.length > 0 && (
        <FeaturedCollections collections={featuredCollections} />
      )}
      <FeaturedCategories categories={homepageCategories} />
      <BestSellersSection
        products={bestSellersSelection.homepageProducts}
        headingType={bestSellersSelection.headingType}
      />
      <WhiteGloveSection />
      <EducationSection />
      <TrustSection />
      <WhyMgSection />
    </>
  )
}
