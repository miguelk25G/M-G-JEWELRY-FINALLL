"use client"

import { useMemo, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Separator } from "@/components/ui/separator"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Palette,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react"
import {
  createCollectionAction,
  deleteCollectionAction,
  toggleCollectionFeaturedAction,
  toggleCollectionStatusAction,
  updateCollectionAction,
} from "@/lib/actions/admin-collections"
import { slugifyCatalogSlug, type CollectionSummary } from "@/lib/catalog-taxonomy"

export interface CollectionProductOption {
  id: string
  name: string
  nameEs: string
  slug: string
  category: string
  categoryLabel: string
  price: number
  image: string
  isActive: boolean
}

const COLOR_PRESETS = [
  { label: "Deep Emerald", hex: "#064E3B" },
  { label: "Forest Emerald", hex: "#047857" },
  { label: "Obsidian Gold", hex: "#B8963F" },
  { label: "Midnight Onyx", hex: "#18181B" },
  { label: "Burgundy Velvet", hex: "#5C1A2A" },
  { label: "Royal Sapphire", hex: "#172554" },
]

export function CollectionsClient({
  collections,
  allProducts,
}: {
  collections: CollectionSummary[]
  allProducts: CollectionProductOption[]
}) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [editingCollection, setEditingCollection] = useState<CollectionSummary | null>(null)

  const [nameInput, setNameInput] = useState("")
  const [slugInput, setSlugInput] = useState("")
  const [slugTouched, setSlugTouched] = useState(false)
  const [primaryColor, setPrimaryColor] = useState("#064E3B")
  const [isActiveInput, setIsActiveInput] = useState(true)
  const [isFeaturedInput, setIsFeaturedInput] = useState(false)
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([])
  const [productSearch, setProductSearch] = useState("")

  const productMap = useMemo(
    () => new Map(allProducts.map((p) => [p.id, p])),
    [allProducts]
  )

  const filteredProductOptions = useMemo(() => {
    const q = productSearch.trim().toLowerCase()
    if (!q) return allProducts
    return allProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.nameEs.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
    )
  }, [allProducts, productSearch])

  const startEditing = (col: CollectionSummary) => {
    setEditingCollection(col)
    setNameInput(col.name)
    setSlugInput(col.slug)
    setSlugTouched(true)
    setPrimaryColor(col.primaryColor || "#064E3B")
    setIsActiveInput(col.isActive)
    setIsFeaturedInput(col.isFeatured)
    setSelectedProductIds([...col.productIds])
    setProductSearch("")
  }

  const resetForm = () => {
    setEditingCollection(null)
    setNameInput("")
    setSlugInput("")
    setSlugTouched(false)
    setPrimaryColor("#064E3B")
    setIsActiveInput(true)
    setIsFeaturedInput(false)
    setSelectedProductIds([])
    setProductSearch("")
  }

  const toggleProductSelection = (productId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    )
  }

  const moveSelectedProduct = (index: number, direction: -1 | 1) => {
    setSelectedProductIds((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsSubmitting(true)
    const formElement = e.currentTarget
    const formData = new FormData(formElement)

    const name = String(formData.get("name") || "").trim()
    const slug = slugifyCatalogSlug(String(formData.get("slug") || name))

    if (!name || !slug) {
      toast.error("Collection name and URL slug are required.")
      setIsSubmitting(false)
      return
    }

    formData.set("slug", slug)
    formData.set("primaryColor", primaryColor.trim())
    formData.set("isActive", isActiveInput ? "true" : "false")
    formData.set("isFeatured", isFeaturedInput ? "true" : "false")
    formData.set("productIdsJson", JSON.stringify(selectedProductIds))

    const res = editingCollection
      ? await updateCollectionAction(editingCollection.id, formData)
      : await createCollectionAction(formData)

    if (res.success) {
      toast.success(
        editingCollection
          ? `"${name}" updated and synchronized with the storefront.`
          : `"${name}" collection created and synchronized with the storefront.`
      )
      resetForm()
      formElement.reset()
      router.refresh()
    } else {
      toast.error(res.error || "Failed to save collection.")
    }

    setIsSubmitting(false)
  }

  const handleToggleActive = async (col: CollectionSummary) => {
    const res = await toggleCollectionStatusAction(col.id, !col.isActive)
    if (res.success) {
      toast.success(
        col.isActive
          ? `"${col.name}" deactivated and hidden from storefront.`
          : `"${col.name}" is now active on the storefront.`
      )
      router.refresh()
    } else {
      toast.error(res.error || "Failed to update collection status.")
    }
  }

  const handleToggleFeatured = async (col: CollectionSummary) => {
    const res = await toggleCollectionFeaturedAction(col.id, !col.isFeatured)
    if (res.success) {
      toast.success(
        col.isFeatured
          ? `"${col.name}" removed from Homepage Featured Collections.`
          : `"${col.name}" is now Featured on the Homepage.`
      )
      router.refresh()
    } else {
      toast.error(res.error || "Failed to update homepage featured setting.")
    }
  }

  const handleDelete = async (col: CollectionSummary) => {
    if (
      !confirm(
        `Delete collection "${col.name}"? Assigned products will NOT be deleted—only their link to this collection will be removed.`
      )
    ) {
      return
    }
    const toastId = toast.loading("Deleting collection...")
    const res = await deleteCollectionAction(col.id)
    if (res.success) {
      toast.success(`Collection "${col.name}" deleted.`, { id: toastId })
      if (editingCollection?.id === col.id) resetForm()
      router.refresh()
    } else {
      toast.error(res.error || "Failed to delete collection.", { id: toastId })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Collections</h1>
          <p className="text-muted-foreground">
            Create and manage curated editorial drops (such as RAÍCES) independently of product categories. Products can belong to multiple collections without duplication.
          </p>
        </div>
        <Button variant="outline" asChild className="gap-2 shrink-0">
          <Link href="/admin/categories">
            <FolderOpen className="h-4 w-4" />
            Manage Product Categories
          </Link>
        </Button>
      </div>

      <div className="grid xl:grid-cols-12 gap-6">
        {/* Create / Edit Collection Form */}
        <Card className="xl:col-span-5 border-border bg-card h-fit">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>
                  {editingCollection ? `Edit Collection: ${editingCollection.name}` : "Create New Collection"}
                </CardTitle>
                <CardDescription>
                  {editingCollection
                    ? "Update banners, bilingual copy, visibility, and assigned products."
                    : "Launch a new seasonal or themed jewelry drop without touching code."}
                </CardDescription>
              </div>
              {editingCollection && (
                <Button variant="ghost" size="icon" onClick={resetForm} aria-label="Cancel edit">
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSubmit}
              className="space-y-4"
              key={editingCollection ? editingCollection.id : "new-collection"}
            >
              {/* Names EN / ES */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="col-name">Collection Name (English) *</Label>
                  <Input
                    id="col-name"
                    name="name"
                    value={nameInput}
                    onChange={(e) => {
                      const val = e.target.value
                      setNameInput(val)
                      if (!slugTouched) setSlugInput(slugifyCatalogSlug(val))
                    }}
                    placeholder="e.g. RAÍCES"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="col-nameEs">Collection Name (Spanish)</Label>
                  <Input
                    id="col-nameEs"
                    name="nameEs"
                    defaultValue={editingCollection?.nameEs || ""}
                    placeholder="e.g. RAÍCES"
                  />
                </div>
              </div>

              {/* Subtitles EN / ES */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="col-subtitle">Subtitle (English)</Label>
                  <Input
                    id="col-subtitle"
                    name="subtitle"
                    defaultValue={editingCollection?.subtitle || ""}
                    placeholder="e.g. The Emerald Drop"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="col-subtitleEs">Subtitle (Spanish)</Label>
                  <Input
                    id="col-subtitleEs"
                    name="subtitleEs"
                    defaultValue={editingCollection?.subtitleEs || ""}
                    placeholder="e.g. La Colección Esmeralda"
                  />
                </div>
              </div>

              {/* Taglines EN / ES */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="col-tagline">Tagline (English)</Label>
                  <Input
                    id="col-tagline"
                    name="tagline"
                    defaultValue={editingCollection?.tagline || ""}
                    placeholder="e.g. A piece of home."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="col-taglineEs">Tagline (Spanish)</Label>
                  <Input
                    id="col-taglineEs"
                    name="taglineEs"
                    defaultValue={editingCollection?.taglineEs || ""}
                    placeholder="e.g. Un pedacito de casa."
                  />
                </div>
              </div>

              {/* Slug + Display Order */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="col-slug">URL Slug *</Label>
                  <Input
                    id="col-slug"
                    name="slug"
                    value={slugInput}
                    onChange={(e) => {
                      setSlugTouched(true)
                      setSlugInput(e.target.value)
                    }}
                    placeholder="e.g. raices"
                    pattern="^[a-z0-9-]+$"
                    title="Lowercase letters, numbers, and hyphens only"
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Public URL: <span className="font-mono">/collections/{slugInput || "..."}</span>
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="col-sortOrder">Display Order</Label>
                  <Input
                    id="col-sortOrder"
                    name="sortOrder"
                    type="number"
                    defaultValue={editingCollection?.sortOrder ?? collections.length + 1}
                  />
                </div>
              </div>

              {/* Primary Accent Color */}
              <div className="space-y-2">
                <Label htmlFor="col-color" className="flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5 text-muted-foreground" />
                  Primary Theme Color
                </Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : "#064E3B"}
                    onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                    className="h-9 w-11 cursor-pointer rounded border border-border bg-transparent p-0.5"
                    aria-label="Pick primary collection color"
                  />
                  <Input
                    id="col-color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    placeholder="#064E3B"
                    className="font-mono text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setPrimaryColor(preset.hex)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                        primaryColor.toUpperCase() === preset.hex
                          ? "border-foreground bg-foreground/10 text-foreground"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.hex }}
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Descriptions EN / ES */}
              <div className="space-y-1.5">
                <Label htmlFor="col-desc">Description (English)</Label>
                <Textarea
                  id="col-desc"
                  name="description"
                  defaultValue={editingCollection?.description || ""}
                  rows={3}
                  placeholder="Tell the story behind this collection..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="col-descEs">Description (Spanish)</Label>
                <Textarea
                  id="col-descEs"
                  name="descriptionEs"
                  defaultValue={editingCollection?.descriptionEs || ""}
                  rows={3}
                  placeholder="Cuenta la historia de esta colección..."
                />
              </div>

              <Separator />

              {/* Cover Image */}
              <div className="space-y-2">
                <Label htmlFor="col-image" className="flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-muted-foreground" />
                  Collection Cover Image (Card / Portrait)
                </Label>
                {editingCollection?.image && (
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-secondary/20 p-2">
                    <div className="relative h-14 w-12 overflow-hidden rounded bg-secondary shrink-0">
                      <Image
                        src={editingCollection.image}
                        alt={editingCollection.name}
                        fill
                        className="object-cover"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Current cover image preserved unless you upload a new file or replace the URL below.
                    </p>
                  </div>
                )}
                <Input id="col-image" name="image" type="file" accept="image/*" className="cursor-pointer" />
                <Input
                  id="col-imageUrl"
                  name="imageUrl"
                  defaultValue={editingCollection?.image || ""}
                  placeholder="Or paste cover image URL (https://...)"
                  className="text-xs"
                />
              </div>

              {/* Banner Image 16:9 */}
              <div className="space-y-2">
                <Label htmlFor="col-banner" className="flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-muted-foreground" />
                  Collection Banner Image (16:9 Hero)
                </Label>
                {editingCollection?.bannerImage && (
                  <div className="space-y-1.5 rounded-lg border border-border bg-secondary/20 p-2">
                    <div className="relative aspect-video w-full overflow-hidden rounded bg-secondary">
                      <Image
                        src={editingCollection.bannerImage}
                        alt={`${editingCollection.name} banner`}
                        fill
                        className="object-cover"
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Current 16:9 banner preserved unless replaced below.
                    </p>
                  </div>
                )}
                <Input
                  id="col-banner"
                  name="bannerImage"
                  type="file"
                  accept="image/*"
                  className="cursor-pointer"
                />
                <Input
                  id="col-bannerUrl"
                  name="bannerImageUrl"
                  defaultValue={editingCollection?.bannerImage || ""}
                  placeholder="Or paste 16:9 banner image URL (https://...)"
                  className="text-xs"
                />
              </div>

              <Separator />

              {/* Visibility Toggles */}
              <div className="space-y-3 rounded-lg border border-border bg-secondary/20 p-3">
                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span>Active (Published on Storefront)</span>
                  <Switch checked={isActiveInput} onCheckedChange={setIsActiveInput} />
                </label>
                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                    Featured on Homepage
                  </span>
                  <Switch checked={isFeaturedInput} onCheckedChange={setIsFeaturedInput} />
                </label>
              </div>

              <Separator />

              {/* Assigned Products Searchable Picker */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label>Assigned Products ({selectedProductIds.length})</Label>
                  {selectedProductIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedProductIds([])}
                      className="text-xs text-muted-foreground underline hover:text-foreground"
                    >
                      Clear selection
                    </button>
                  )}
                </div>

                {selectedProductIds.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-border bg-secondary/20 p-2 max-h-44 overflow-y-auto">
                    {selectedProductIds.map((pid, idx) => {
                      const prod = productMap.get(pid)
                      if (!prod) return null
                      return (
                        <div
                          key={pid}
                          className="flex items-center justify-between gap-2 rounded border border-border/60 bg-background px-2 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] font-mono text-muted-foreground w-4">
                              #{idx + 1}
                            </span>
                            <div className="relative h-6 w-6 rounded overflow-hidden bg-secondary shrink-0">
                              <Image src={prod.image} alt={prod.name} fill className="object-cover" />
                            </div>
                            <span className="font-medium truncate">{prod.name}</span>
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 capitalize">
                              {prod.categoryLabel}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              disabled={idx === 0}
                              onClick={() => moveSelectedProduct(idx, -1)}
                              aria-label="Move up"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              disabled={idx === selectedProductIds.length - 1}
                              onClick={() => moveSelectedProduct(idx, 1)}
                              aria-label="Move down"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-red-400"
                              onClick={() => toggleProductSelection(pid)}
                              aria-label={`Remove ${prod.name}`}
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search existing products to assign..."
                    className="pl-8 h-9 text-sm"
                  />
                </div>

                <div className="max-h-52 overflow-y-auto rounded-lg border border-border divide-y divide-border/60">
                  {filteredProductOptions.length === 0 ? (
                    <p className="p-3 text-center text-xs text-muted-foreground">
                      No matching products found.
                    </p>
                  ) : (
                    filteredProductOptions.map((prod) => {
                      const isChecked = selectedProductIds.includes(prod.id)
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => toggleProductSelection(prod.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                            isChecked ? "bg-foreground/10" : "hover:bg-muted/50"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                isChecked
                                  ? "border-foreground bg-foreground text-background"
                                  : "border-muted-foreground/50"
                              }`}
                            >
                              {isChecked && <Check className="h-3 w-3" />}
                            </span>
                            <div className="relative h-7 w-7 rounded overflow-hidden bg-secondary shrink-0">
                              <Image src={prod.image} alt={prod.name} fill className="object-cover" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-foreground truncate">{prod.name}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {prod.categoryLabel}
                                {!prod.isActive ? " • Inactive (hidden publicly)" : ""}
                              </p>
                            </div>
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                {editingCollection && (
                  <Button type="button" variant="outline" onClick={resetForm} className="flex-1">
                    Cancel
                  </Button>
                )}
                <Button type="submit" className="flex-1" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {isSubmitting
                    ? "Saving..."
                    : editingCollection
                    ? "Save Collection"
                    : "Create Collection"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Collections List */}
        <Card className="xl:col-span-7 h-fit">
          <CardHeader>
            <CardTitle>Existing Collections ({collections.length})</CardTitle>
            <CardDescription>
              Active collections appear automatically in the storefront Shop menu and /collections. Featured collections are highlighted on the homepage.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[70px]">Media</TableHead>
                  <TableHead>Collection</TableHead>
                  <TableHead>Products</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Homepage</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {collections.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                      No editorial collections created yet. Create RAÍCES or your first drop on the left.
                    </TableCell>
                  </TableRow>
                ) : (
                  collections.map((col) => (
                    <TableRow key={col.id}>
                      <TableCell>
                        <div className="relative h-12 w-12 overflow-hidden rounded-lg bg-secondary border border-border/50">
                          <Image
                            src={col.image || col.bannerImage || "/placeholder.svg"}
                            alt={col.name}
                            fill
                            className="object-cover"
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {col.primaryColor && (
                            <span
                              className="h-3 w-3 rounded-full border border-white/25 shrink-0"
                              style={{ backgroundColor: col.primaryColor }}
                            />
                          )}
                          <span className="font-semibold">{col.name}</span>
                        </div>
                        {col.subtitle && (
                          <div className="text-xs text-muted-foreground">{col.subtitle}</div>
                        )}
                        <Link
                          href={`/collections/${col.slug}`}
                          target="_blank"
                          className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-mono text-muted-foreground hover:text-foreground"
                        >
                          /collections/{col.slug}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <Badge variant="secondary" className="w-fit text-xs">
                            {col.activeProductCount} live
                          </Badge>
                          {col.productCount !== col.activeProductCount && (
                            <span className="text-[10px] text-muted-foreground">
                              {col.productCount} total
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground font-mono">
                        {col.sortOrder}
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={col.isFeatured}
                          onCheckedChange={() => handleToggleFeatured(col)}
                          aria-label={`Feature ${col.name} on homepage`}
                        />
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={col.isActive}
                          onCheckedChange={() => handleToggleActive(col)}
                          aria-label={`Toggle ${col.name} active`}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="hover:bg-accent"
                          onClick={() => startEditing(col)}
                          aria-label={`Edit ${col.name}`}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                          onClick={() => handleDelete(col)}
                          aria-label={`Delete ${col.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
