'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Menu, Search, ShoppingBag, Heart, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Logo } from '@/components/brand/logo'
import { useTranslation } from '@/i18n/locale-context'
import { useCartStore } from '@/lib/store/cart-store'
import { useFavoritesStore } from '@/lib/store/favorites-store'
import { LanguageSwitcher } from './language-switcher'
import { CartDrawer } from '@/components/cart/cart-drawer'

export interface NavCategoryItem {
  slug: string
  name: string
  nameEs?: string
}

export interface NavCollectionItem {
  slug: string
  name: string
  nameEs?: string
  subtitle?: string
  subtitleEs?: string
  primaryColor?: string | null
}

interface HeaderProps {
  categories?: NavCategoryItem[]
  collections?: NavCollectionItem[]
}

export function Header({ categories = [], collections = [] }: HeaderProps) {
  const { t, locale } = useTranslation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const cartItemCount = useCartStore((state) => state.itemCount())
  const favoritesCount = useFavoritesStore((state) => state.itemCount())
  const openCart = useCartStore((state) => state.openCart)

  const getCategoryLabel = (cat: NavCategoryItem) =>
    locale === 'es' ? cat.nameEs || cat.name : cat.name

  const getCollectionLabel = (col: NavCollectionItem) =>
    locale === 'es' ? col.nameEs || col.name : col.name

  const getCollectionSubtitle = (col: NavCollectionItem) =>
    locale === 'es' ? col.subtitleEs || col.subtitle : col.subtitle

  // Show top 3 active categories directly in top bar; all categories & collections are accessible in Collections dropdown & mobile sheet
  const topBarCategories = categories.slice(0, 3)

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 lg:px-8">
        {/* Mobile menu button */}
        <div className="flex lg:hidden">
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="-m-2.5 w-12 h-12">
                <span className="sr-only">Open menu</span>
                <Menu className="!h-8 !w-8" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-full max-w-xs bg-background overflow-y-auto">
              <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
              <div className="flex items-center justify-between pt-1">
                <Logo variant="icon" size="sm" />
              </div>
              <div className="mt-6 flow-root">
                <div className="-my-6 divide-y divide-border">
                  {/* Active Collections */}
                  {collections.length > 0 && (
                    <div className="space-y-1.5 py-5">
                      <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {t('nav.collections')}
                      </p>
                      {collections.map((col) => (
                        <Link
                          key={col.slug}
                          href={`/collections/${col.slug}`}
                          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          {col.primaryColor && (
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/20"
                              style={{ backgroundColor: col.primaryColor }}
                            />
                          )}
                          <span className="flex flex-col">
                            <span>{getCollectionLabel(col)}</span>
                            {getCollectionSubtitle(col) && (
                              <span className="text-xs font-normal text-muted-foreground">
                                {getCollectionSubtitle(col)}
                              </span>
                            )}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}

                  {/* Shop Categories & Links */}
                  <div className="space-y-1.5 py-5">
                    <Link
                      href="/collections"
                      className="block rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t('featured.allCollections')}
                    </Link>
                    {categories.map((cat) => (
                      <Link
                        key={cat.slug}
                        href={`/collections/${cat.slug}`}
                        className="block rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        {getCategoryLabel(cat)}
                      </Link>
                    ))}
                    <Link
                      href="/collections/best-sellers"
                      className="block rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t('nav.bestSellers')}
                    </Link>
                    <Link
                      href="/white-glove"
                      className="block rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t('nav.whiteGlove')}
                    </Link>
                  </div>

                  {/* Company */}
                  <div className="py-5 space-y-1.5">
                    <Link
                      href="/about"
                      className="block rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t('nav.about')}
                    </Link>
                    <Link
                      href="/education"
                      className="block rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t('nav.education')}
                    </Link>
                    <Link
                      href="/contact"
                      className="block rounded-lg px-3 py-2 text-base font-medium text-foreground hover:bg-accent"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t('nav.contact')}
                    </Link>
                  </div>

                  <div className="py-5">
                    <LanguageSwitcher />
                  </div>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>

        {/* Logo */}
        <div className="flex z-10 lg:flex-1">
          <Logo variant="icon" size="sm" className="lg:hidden" />
          <Logo variant="icon" size="md" className="hidden lg:flex" />
        </div>

        {/* Desktop navigation */}
        <div className="hidden lg:flex lg:items-center lg:gap-x-7">
          {/* Dynamic Collections & Categories Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
              {t('nav.collections')}
              <ChevronDown className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60 bg-background">
              <DropdownMenuItem asChild>
                <Link href="/collections" className="font-medium">
                  {t('featured.allCollections')}
                </Link>
              </DropdownMenuItem>

              {collections.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {t('featured.curatedCollections')}
                  </DropdownMenuLabel>
                  {collections.map((col) => (
                    <DropdownMenuItem key={col.slug} asChild>
                      <Link
                        href={`/collections/${col.slug}`}
                        className="flex items-center gap-2"
                      >
                        {col.primaryColor && (
                          <span
                            className="h-2 w-2 rounded-full shrink-0 border border-white/20"
                            style={{ backgroundColor: col.primaryColor }}
                          />
                        )}
                        <span className="flex flex-col">
                          <span className="font-medium">{getCollectionLabel(col)}</span>
                          {getCollectionSubtitle(col) && (
                            <span className="text-[11px] text-muted-foreground">
                              {getCollectionSubtitle(col)}
                            </span>
                          )}
                        </span>
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </>
              )}

              {categories.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {t('featured.shopByCategory')}
                  </DropdownMenuLabel>
                  {categories.map((cat) => (
                    <DropdownMenuItem key={cat.slug} asChild>
                      <Link href={`/collections/${cat.slug}`}>
                        {getCategoryLabel(cat)}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Top Active Categories */}
          {topBarCategories.map((cat) => (
            <Link
              key={cat.slug}
              href={`/collections/${cat.slug}`}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {getCategoryLabel(cat)}
            </Link>
          ))}

          {/* Direct link to first active collection (e.g. RAÍCES) */}
          {collections[0] && (
            <Link
              href={`/collections/${collections[0].slug}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground transition-colors hover:opacity-80"
            >
              {collections[0].primaryColor && (
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: collections[0].primaryColor }}
                />
              )}
              {getCollectionLabel(collections[0])}
            </Link>
          )}

          <Link
            href="/collections/best-sellers"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {t('nav.bestSellers')}
          </Link>

          <Link
            href="/white-glove"
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {t('nav.whiteGlove')}
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
              {t('nav.about')}
              <ChevronDown className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="bg-background">
              <DropdownMenuItem asChild>
                <Link href="/about">{t('nav.about')}</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/education">{t('nav.education')}</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/faq">{t('nav.faq')}</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/contact">{t('nav.contact')}</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Right side actions */}
        <div className="flex flex-1 items-center justify-end gap-2">
          <div className="hidden lg:block">
            <LanguageSwitcher />
          </div>

          <Button variant="ghost" size="icon" asChild>
            <Link href="/search">
              <Search className="h-5 w-5" />
              <span className="sr-only">{t('nav.search')}</span>
            </Link>
          </Button>

          <Button variant="ghost" size="icon" asChild className="relative">
            <Link href="/favorites">
              <Heart className="h-5 w-5" />
              {favoritesCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">
                  {favoritesCount}
                </span>
              )}
              <span className="sr-only">{t('favorites.title')}</span>
            </Link>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="relative"
            onClick={openCart}
          >
            <ShoppingBag className="h-5 w-5" />
            {cartItemCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">
                {cartItemCount}
              </span>
            )}
            <span className="sr-only">{t('nav.cart')}</span>
          </Button>
        </div>
      </nav>

      <CartDrawer />
    </header>
  )
}
