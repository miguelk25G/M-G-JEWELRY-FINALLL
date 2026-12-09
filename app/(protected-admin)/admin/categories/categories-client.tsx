"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Switch } from "@/components/ui/switch"
import { Edit, Trash2, X, ExternalLink, Layers, Sparkles } from "lucide-react"
import {
  createCategory,
  deleteCategory,
  toggleCategoryFeatured,
  toggleCategoryStatus,
  updateCategory,
} from "@/lib/actions/admin-categories"
import { slugifyCatalogSlug, type CategoryRecord } from "@/lib/catalog-taxonomy"

export function CategoriesClient({ categories }: { categories: CategoryRecord[] }) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [editingCategory, setEditingCategory] = useState<CategoryRecord | null>(null)
  const [nameInput, setNameInput] = useState("")
  const [slugInput, setSlugInput] = useState("")
  const [slugTouched, setSlugTouched] = useState(false)
  const [isActiveInput, setIsActiveInput] = useState(true)
  const [isFeaturedInput, setIsFeaturedInput] = useState(false)

  const startEditing = (cat: CategoryRecord) => {
    setEditingCategory(cat)
    setNameInput(cat.name)
    setSlugInput(cat.slug)
    setSlugTouched(true)
    setIsActiveInput(cat.isActive)
    setIsFeaturedInput(cat.isFeatured)
  }

  const resetForm = () => {
    setEditingCategory(null)
    setNameInput("")
    setSlugInput("")
    setSlugTouched(false)
    setIsActiveInput(true)
    setIsFeaturedInput(false)
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsSubmitting(true)
    const formElement = e.currentTarget
    const formData = new FormData(formElement)

    const name = String(formData.get("name") || "").trim()
    const slug = slugifyCatalogSlug(String(formData.get("slug") || name))

    if (!name || !slug) {
      toast.error("Category name and URL slug are required.")
      setIsSubmitting(false)
      return
    }

    formData.set("slug", slug)
    formData.set("isActive", isActiveInput ? "true" : "false")
    formData.set("isFeatured", isFeaturedInput ? "true" : "false")

    const isVirtualRecord =
      editingCategory &&
      (editingCategory.id.startsWith("default_") ||
        editingCategory.id.startsWith("legacy_") ||
        editingCategory.id.startsWith("inferred_"))

    const res =
      editingCategory && !isVirtualRecord
        ? await updateCategory(editingCategory.id, formData)
        : await createCategory(formData)

    if (res.success) {
      toast.success(
        editingCategory && !isVirtualRecord
          ? "Category updated and synchronized across product forms and storefront."
          : "Category created and now available in product forms and storefront."
      )
      resetForm()
      formElement.reset()
      router.refresh()
    } else {
      toast.error(res.error || "Failed to save category.")
    }

    setIsSubmitting(false)
  }

  const handleDelete = async (cat: CategoryRecord) => {
    if (cat.productCount > 0) {
      toast.error(
        `Cannot delete "${cat.name}" while ${cat.productCount} product(s) are assigned to it. Reassign those products first.`
      )
      return
    }
    if (!confirm(`Are you sure you want to permanently delete "${cat.name}"?`)) return

    const toastId = toast.loading("Deleting category...")
    const res = await deleteCategory(cat.id)
    if (res.success) {
      toast.success("Category deleted.", { id: toastId })
      if (editingCategory?.id === cat.id) resetForm()
      router.refresh()
    } else {
      toast.error(res.error || "Failed to delete category.", { id: toastId })
    }
  }

  const handleToggleActive = async (cat: CategoryRecord) => {
    const res = await toggleCategoryStatus(cat.id, !cat.isActive)
    if (res.success) {
      toast.success(cat.isActive ? `"${cat.name}" hidden from storefront.` : `"${cat.name}" is now active.`)
      router.refresh()
    } else {
      toast.error(res.error || "Failed to update category status.")
    }
  }

  const handleToggleFeatured = async (cat: CategoryRecord) => {
    const res = await toggleCategoryFeatured(cat.id, !cat.isFeatured)
    if (res.success) {
      toast.success(
        cat.isFeatured
          ? `"${cat.name}" removed from homepage featured categories.`
          : `"${cat.name}" featured on homepage.`
      )
      router.refresh()
    } else {
      toast.error(res.error || "Failed to update featured toggle.")
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Product Categories</h1>
          <p className="text-muted-foreground">
            Manage jewelry categories (e.g. Chains, Bracelets, Earrings, Necklaces, Rings). Categories created here automatically appear in Add/Edit Product forms and the public storefront.
          </p>
        </div>
        <Button variant="outline" asChild className="gap-2 shrink-0">
          <Link href="/admin/collections">
            <Layers className="h-4 w-4" />
            Manage Editorial Collections
          </Link>
        </Button>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1 border-border bg-card h-fit">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>{editingCategory ? "Edit Category" : "New Category"}</CardTitle>
                <CardDescription>
                  {editingCategory
                    ? `Editing "${editingCategory.name}". Slug updates sync products automatically.`
                    : "Create a product category for your jewelry catalog."}
                </CardDescription>
              </div>
              {editingCategory && (
                <Button variant="ghost" size="icon" onClick={resetForm} aria-label="Cancel editing">
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSubmit}
              className="space-y-4"
              key={editingCategory ? editingCategory.id : "new-category"}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Name (English) *</Label>
                  <Input
                    id="name"
                    name="name"
                    value={nameInput}
                    onChange={(e) => {
                      const val = e.target.value
                      setNameInput(val)
                      if (!slugTouched) {
                        setSlugInput(slugifyCatalogSlug(val))
                      }
                    }}
                    placeholder="e.g. Pendants"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nameEs">Name (Spanish)</Label>
                  <Input
                    id="nameEs"
                    name="nameEs"
                    defaultValue={editingCategory?.nameEs || ""}
                    placeholder="e.g. Dijes"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="slug">URL Slug *</Label>
                  <Input
                    id="slug"
                    name="slug"
                    value={slugInput}
                    onChange={(e) => {
                      setSlugTouched(true)
                      setSlugInput(e.target.value)
                    }}
                    placeholder="e.g. pendants"
                    pattern="^[a-z0-9-]+$"
                    title="Lowercase letters, numbers, and hyphens only"
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Public URL: <span className="font-mono">/collections/{slugInput || "..."}</span>
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sortOrder">Order</Label>
                  <Input
                    id="sortOrder"
                    name="sortOrder"
                    type="number"
                    defaultValue={editingCategory?.sortOrder ?? categories.length + 1}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="image">Category Cover Image</Label>
                <Input id="image" name="image" type="file" accept="image/*" className="cursor-pointer" />
                <Input
                  id="imageUrl"
                  name="imageUrl"
                  defaultValue={editingCategory?.image || ""}
                  placeholder="Or paste image URL (https://...)"
                  className="text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description (English)</Label>
                <Textarea
                  id="description"
                  name="description"
                  defaultValue={editingCategory?.description || ""}
                  rows={2}
                  placeholder="Discover our curated selection..."
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="descriptionEs">Description (Spanish)</Label>
                <Textarea
                  id="descriptionEs"
                  name="descriptionEs"
                  defaultValue={editingCategory?.descriptionEs || ""}
                  rows={2}
                  placeholder="Descubre nuestra selección..."
                />
              </div>

              <div className="space-y-3 rounded-lg border border-border bg-secondary/20 p-3">
                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span>Active (Visible on Storefront)</span>
                  <Switch checked={isActiveInput} onCheckedChange={setIsActiveInput} />
                </label>
                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                    Featured on Homepage
                  </span>
                  <Switch checked={isFeaturedInput} onCheckedChange={setIsFeaturedInput} />
                </label>
              </div>

              <div className="flex gap-2">
                {editingCategory && (
                  <Button type="button" variant="outline" onClick={resetForm} className="flex-1">
                    Cancel
                  </Button>
                )}
                <Button type="submit" className="flex-1" disabled={isSubmitting}>
                  {isSubmitting
                    ? "Saving..."
                    : editingCategory
                    ? "Save Changes"
                    : "Add Category"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[60px]">Image</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Public URL</TableHead>
                <TableHead>Products</TableHead>
                <TableHead>Featured</TableHead>
                <TableHead>Active</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    No categories yet. Create your first product category on the left.
                  </TableCell>
                </TableRow>
              ) : null}
              {categories.map((cat) => {
                const isVirtual =
                  cat.id.startsWith("default_") ||
                  cat.id.startsWith("legacy_") ||
                  cat.id.startsWith("inferred_")
                return (
                  <TableRow key={cat.id}>
                    <TableCell>
                      <div className="relative h-10 w-10 overflow-hidden rounded bg-secondary border border-border/50">
                        <Image
                          src={cat.image || "/placeholder.svg"}
                          alt={cat.name}
                          fill
                          className="object-cover"
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold">{cat.name}</div>
                      <div className="text-xs text-muted-foreground">{cat.nameEs}</div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs font-mono">
                      <Link
                        href={`/collections/${cat.slug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 hover:text-foreground"
                      >
                        /collections/{cat.slug}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-xs">
                        {cat.productCount}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={cat.isFeatured}
                        disabled={isVirtual}
                        onCheckedChange={() => handleToggleFeatured(cat)}
                        aria-label={`Feature ${cat.name} on homepage`}
                      />
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={cat.isActive}
                        disabled={isVirtual}
                        onCheckedChange={() => handleToggleActive(cat)}
                        aria-label={`Toggle ${cat.name} active`}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="hover:bg-accent"
                        onClick={() => startEditing(cat)}
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      {!isVirtual && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                          onClick={() => handleDelete(cat)}
                          aria-label={`Delete ${cat.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  )
}
