"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { createProductAction, type ProductFormErrorField } from "@/lib/actions/products"
import {
  ProductVariantsEditor,
  type VariantDraftRow,
  validateVariantDrafts,
} from "@/components/admin/product-variants-editor"
import {
  CollectionsMultiSelect,
  type SelectableCollectionOption,
} from "@/components/admin/collections-multi-select"
import { formatAdminErrorMessage, type VariantType } from "@/lib/inventory"
import { STONE_TYPE_PRESETS, doesStoneTypeMatchPreset, normalizeStoneTypeInput } from "@/lib/gemstones"
import { Loader2, ArrowLeft, UploadCloud, Infinity as InfinityIcon, Check, AlertTriangle } from "lucide-react"
import { toast } from "sonner"

export interface SelectableCategoryOption {
  slug: string
  name: string
  nameEs?: string
  isActive: boolean
}

export function NewProductClient({
  categories,
  collections,
}: {
  categories: SelectableCategoryOption[]
  collections: SelectableCollectionOption[]
}) {
  const router = useRouter()
  const errorBannerRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [errorField, setErrorField] = useState<ProductFormErrorField | null>(null)

  // Controlled form state so failed submissions never clear or reset any field
  const [name, setName] = useState("")
  const [nameEs, setNameEs] = useState("")
  const [sku, setSku] = useState("")
  const [category, setCategory] = useState("")
  const [description, setDescription] = useState("")
  const [descriptionEs, setDescriptionEs] = useState("")
  const [metalColor, setMetalColor] = useState("Yellow Gold")
  const [material, setMaterial] = useState("14K")
  const [stoneType, setStoneType] = useState("None")
  const [price, setPrice] = useState("")
  const [comparePrice, setComparePrice] = useState("")
  const [weight, setWeight] = useState("")
  const [length, setLength] = useState("")
  const [sizes, setSizes] = useState("")
  const [imageUrls, setImageUrls] = useState("")
  const [selectedFileName, setSelectedFileName] = useState("")

  const [stockMode, setStockMode] = useState<"limited" | "unlimited">("limited")
  const [inventoryQty, setInventoryQty] = useState<number>(1)
  const [selectedCollectionIds, setSelectedCollectionIds] = useState<string[]>([])

  // Product Variants state
  const [hasVariants, setHasVariants] = useState(false)
  const [variantType, setVariantType] = useState<VariantType>("length")
  const [variants, setVariants] = useState<VariantDraftRow[]>([])

  const showValidationError = (
    rawError: unknown,
    field?: ProductFormErrorField | null,
    fallback = "Unable to save product. Please review the form and try again."
  ) => {
    const cleanMsg = formatAdminErrorMessage(rawError, fallback)
    setError(cleanMsg)
    setErrorField(field ?? null)
    toast.error(cleanMsg)
    requestAnimationFrame(() => {
      errorBannerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
    })
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError("")
    setErrorField(null)

    if (!name.trim()) {
      showValidationError("Product name is required.", "name")
      return
    }
    if (!category.trim()) {
      showValidationError("Please select a product category.", "category")
      return
    }
    if (!description.trim()) {
      showValidationError("Product description is required.", "description")
      return
    }

    if (hasVariants) {
      const variantErrors = validateVariantDrafts(variants)
      if (variantErrors.length > 0) {
        showValidationError(variantErrors[0], "variants")
        return
      }
    } else {
      const parsedPrice = Number(price)
      if (!price.trim() || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        showValidationError("Selling price must be greater than $0.00 USD.", "price")
        return
      }
    }

    const attachedFile = fileInputRef.current?.files?.[0]
    if (!attachedFile && !imageUrls.trim()) {
      showValidationError(
        "At least one product image (uploaded file or image URL) is required.",
        "images"
      )
      return
    }

    setIsSubmitting(true)

    try {
      const formData = new FormData()
      formData.set("name", name.trim())
      formData.set("nameEs", nameEs.trim())
      formData.set("sku", sku.trim())
      formData.set("category", category)
      formData.set("description", description.trim())
      formData.set("descriptionEs", descriptionEs.trim())
      formData.set("metalColor", metalColor.trim() || "Yellow Gold")
      formData.set("material", material.trim())
      formData.set("stoneType", normalizeStoneTypeInput(stoneType))
      formData.set("price", price)
      formData.set("comparePrice", comparePrice)
      formData.set("weight", weight)
      formData.set("length", length)
      formData.set("sizes", sizes)
      formData.set("imageUrls", imageUrls.trim())
      if (attachedFile && attachedFile.size > 0) {
        formData.set("image", attachedFile)
      }
      formData.set("stockMode", stockMode)
      formData.set("inventoryQty", stockMode === "unlimited" ? "-1" : String(Math.max(0, inventoryQty)))
      formData.set("hasVariants", hasVariants ? "true" : "false")
      formData.set("variantType", variantType)
      formData.set("collectionIdsJson", JSON.stringify(selectedCollectionIds))
      if (hasVariants) {
        formData.set("variantsJson", JSON.stringify(variants))
      }

      const res = await createProductAction(formData)
      if (res && res.success) {
        toast.success(`Product "${res.product?.name || name.trim()}" created successfully.`)
        router.push("/admin/products")
        router.refresh()
        return
      }

      showValidationError(
        res?.error || "Failed to create product. Please review your form entries and try again.",
        res?.field ?? null
      )
      setIsSubmitting(false)
    } catch (err: any) {
      showValidationError(
        err,
        null,
        "Unable to save the product due to a server error. Your form entries have been preserved—please try again."
      )
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-4">
        <Button variant="outline" size="icon" onClick={() => router.push("/admin/products")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold">Add New Product</h1>
          <p className="text-muted-foreground">Upload your jewelry directly to the store</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Product Details</CardTitle>
            <CardDescription>Enter the name, prices, category, collections, and specifics of the jewelry piece.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <div
                ref={errorBannerRef}
                role="alert"
                className="p-3.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-400 text-sm flex items-start gap-2.5"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-medium text-red-300">Could not save product</p>
                  <p>{error}</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Product Name (English) *</Label>
                <Input
                  id="name"
                  name="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (errorField === "name") setErrorField(null)
                  }}
                  required
                  placeholder="e.g. 10K Yellow Gold Rope Chain"
                  className={errorField === "name" ? "border-red-500 focus-visible:ring-red-500" : undefined}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="nameEs">Product Name (Spanish)</Label>
                <Input
                  id="nameEs"
                  name="nameEs"
                  value={nameEs}
                  onChange={(e) => setNameEs(e.target.value)}
                  placeholder="e.g. Cadena Rope de Oro Amarillo 10K"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="sku">SKU (Optional)</Label>
                <Input
                  id="sku"
                  name="sku"
                  value={sku}
                  onChange={(e) => {
                    setSku(e.target.value)
                    if (errorField === "sku") setErrorField(null)
                  }}
                  placeholder="e.g. MG-ROPE-10K"
                  className={`font-mono ${errorField === "sku" ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                />
                {errorField === "sku" && (
                  <p className="text-xs text-red-400">
                    Each active product must have a unique SKU.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Category *</Label>
                <select
                  id="category"
                  name="category"
                  value={category}
                  onChange={(e) => {
                    const val = e.target.value
                    setCategory(val)
                    if (errorField === "category") setErrorField(null)
                    if (val === "chains" || val === "necklaces") setVariantType("length")
                    else if (val === "rings") setVariantType("ring_size")
                    else if (val === "bracelets") setVariantType("bracelet_size")
                  }}
                  className={`flex h-10 w-full items-center justify-between rounded-md border bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                    errorField === "category" ? "border-red-500" : "border-input"
                  }`}
                  required
                >
                  <option value="">Select Category...</option>
                  {categories.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {cat.name}
                      {!cat.isActive ? " (Inactive)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Searchable Collections Multi-Select (Independent of Category) */}
            <div className="space-y-2">
              <Label>Collections (Optional, Multi-Select)</Label>
              <CollectionsMultiSelect
                collections={collections}
                selectedIds={selectedCollectionIds}
                onChange={setSelectedCollectionIds}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description (English) *</Label>
              <Textarea
                id="description"
                name="description"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value)
                  if (errorField === "description") setErrorField(null)
                }}
                required
                placeholder="Beautiful diamond bracelet or solid gold chain..."
                rows={3}
                className={errorField === "description" ? "border-red-500 focus-visible:ring-red-500" : undefined}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="descriptionEs">Description (Spanish, Optional)</Label>
              <Textarea
                id="descriptionEs"
                name="descriptionEs"
                value={descriptionEs}
                onChange={(e) => setDescriptionEs(e.target.value)}
                placeholder="Descripción en español (opcional)..."
                rows={2}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="metalColor">Metal Color</Label>
                <Input
                  id="metalColor"
                  name="metalColor"
                  required
                  value={metalColor}
                  onChange={(e) => setMetalColor(e.target.value)}
                  placeholder="Yellow Gold, White Gold, Rose Gold..."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="material">Material / Karat</Label>
                <Input
                  id="material"
                  name="material"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  placeholder="10K, 14K, 18K..."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="stoneType">Stone Type</Label>
                <Input
                  id="stoneType"
                  name="stoneType"
                  value={stoneType}
                  onChange={(e) => setStoneType(e.target.value)}
                  placeholder="e.g. Natural Emerald, Natural Diamond, Emerald & Diamond..."
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {STONE_TYPE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStoneType(preset)}
                      className={`text-[11px] px-2 py-0.5 rounded border transition-colors ${
                        doesStoneTypeMatchPreset(stoneType, preset)
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Product Variants Section */}
            <div className="pt-2">
              <ProductVariantsEditor
                hasVariants={hasVariants}
                onHasVariantsChange={setHasVariants}
                variantType={variantType}
                onVariantTypeChange={setVariantType}
                variants={variants}
                onVariantsChange={setVariants}
                baseSku={sku}
              />
            </div>

            {/* Single-Price Fields (shown when variants are disabled) */}
            {!hasVariants && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-2">
                    <Label htmlFor="price">Selling Price ($ USD) *</Label>
                    <Input
                      id="price"
                      name="price"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={price}
                      onChange={(e) => {
                        setPrice(e.target.value)
                        if (errorField === "price") setErrorField(null)
                      }}
                      required={!hasVariants}
                      placeholder="1999.99"
                      className={errorField === "price" ? "border-red-500 focus-visible:ring-red-500" : undefined}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="comparePrice">Compare-at Price ($ USD, Optional)</Label>
                    <Input
                      id="comparePrice"
                      name="comparePrice"
                      type="number"
                      step="0.01"
                      min="0"
                      value={comparePrice}
                      onChange={(e) => setComparePrice(e.target.value)}
                      placeholder="2499.99"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="weight">Weight (grams, optional)</Label>
                    <Input
                      id="weight"
                      name="weight"
                      type="number"
                      step="0.01"
                      min="0"
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                      placeholder="e.g. 12.5"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="length">Length (inches, optional)</Label>
                    <Input
                      id="length"
                      name="length"
                      type="number"
                      step="0.1"
                      min="0"
                      value={length}
                      onChange={(e) => setLength(e.target.value)}
                      placeholder="e.g. 20"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sizes">Available Sizes (comma-separated, same price)</Label>
                    <Input
                      id="sizes"
                      name="sizes"
                      value={sizes}
                      onChange={(e) => setSizes(e.target.value)}
                      placeholder="e.g. 6, 7, 8"
                    />
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {!hasVariants && (
          <Card>
            <CardHeader>
              <CardTitle>Inventory Configuration</CardTitle>
              <CardDescription>Choose Limited Stock or Unlimited Stock (for on-demand wholesale items).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setStockMode("limited")}
                  className={`p-4 rounded-lg border text-left transition-all ${
                    stockMode === "limited"
                      ? "border-foreground bg-foreground/5 ring-1 ring-foreground"
                      : "border-border hover:border-foreground/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">Limited Stock</span>
                    {stockMode === "limited" && <Check className="h-4 w-4" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Enter exact available quantity. Automatically deducts on paid orders.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setStockMode("unlimited")}
                  className={`p-4 rounded-lg border text-left transition-all ${
                    stockMode === "unlimited"
                      ? "border-foreground bg-foreground/5 ring-1 ring-foreground"
                      : "border-border hover:border-foreground/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm flex items-center gap-1.5">
                      <InfinityIcon className="h-4 w-4" />
                      Unlimited Stock
                    </span>
                    {stockMode === "unlimited" && <Check className="h-4 w-4" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    No stock restriction. Ideal for Stuller & Quality Gold on-demand pieces.
                  </p>
                </button>
              </div>

              {stockMode === "limited" && (
                <div className="space-y-2 max-w-xs">
                  <Label htmlFor="inventoryQty">Available Quantity</Label>
                  <Input
                    id="inventoryQty"
                    type="number"
                    min={0}
                    step={1}
                    value={inventoryQty}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10)
                      setInventoryQty(isNaN(val) ? 0 : Math.max(0, val))
                    }}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card className={errorField === "images" ? "border-red-500/60" : undefined}>
          <CardHeader>
            <CardTitle>Product Image *</CardTitle>
            <CardDescription>Upload a high-quality picture of your jewelry</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-2 border-dashed border-border rounded-lg p-10 flex flex-col items-center justify-center text-center hover:bg-muted/50 transition-colors">
              <UploadCloud className="h-10 w-10 text-muted-foreground mb-4" />
              <div className="space-y-2">
                <p className="text-sm font-medium">Upload Product Photo</p>
                <Input
                  ref={fileInputRef}
                  id="image"
                  name="image"
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    setSelectedFileName(f ? f.name : "")
                    if (f && errorField === "images") setErrorField(null)
                  }}
                  className="max-w-[250px] mx-auto cursor-pointer"
                />
                {selectedFileName && (
                  <p className="text-xs text-muted-foreground">
                    Attached file: <span className="font-medium text-foreground">{selectedFileName}</span>
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="imageUrls">Or Image URL (Optional if file uploaded above)</Label>
              <Input
                id="imageUrls"
                name="imageUrls"
                value={imageUrls}
                onChange={(e) => {
                  setImageUrls(e.target.value)
                  if (e.target.value.trim() && errorField === "images") setErrorField(null)
                }}
                placeholder="https://..."
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-4">
          <Button type="button" variant="outline" onClick={() => router.push("/admin/products")}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save & Publish Product
          </Button>
        </div>
      </form>
    </div>
  )
}
