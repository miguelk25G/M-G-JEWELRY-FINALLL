"use server"

import { db } from "@/lib/db"
import { put } from "@vercel/blob"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireAdminSession } from "@/lib/actions/auth-helper"
import {
  createAdminProductService,
  type UpdateInventoryInput,
  type UpdateProductInput,
} from "@/lib/admin-products"
import {
  normalizeCategory,
  normalizeInventoryInput,
  parseImagesList,
  parseStringList,
  resolveRealProductSku,
} from "@/lib/inventory"
import { slugifyCatalogSlug } from "@/lib/catalog-taxonomy"

async function uploadImageFileSafe(file: File): Promise<string> {
  const safeName = (file.name || "jewelry.jpg").replace(/[^a-zA-Z0-9._-]/g, "-")
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const blob = await put(`products/${Date.now()}-${safeName}`, file, {
        access: "public",
      })
      if (blob?.url) return blob.url
    } catch (blobErr) {
      console.warn("[ProductsAction] Vercel Blob upload failed, using inline fallback:", blobErr)
    }
  }
  const arrayBuffer = await file.arrayBuffer()
  const base64 = Buffer.from(arrayBuffer).toString("base64")
  const mime = file.type || "image/jpeg"
  return `data:${mime};base64,${base64}`
}

async function revalidateStorefrontAndAdmin(
  slug?: string,
  categories: string[] = [],
  collectionSlugs: string[] = []
) {
  revalidatePath("/admin/products")
  revalidatePath("/admin/products/new")
  revalidatePath("/(protected-admin)/admin/products")
  revalidatePath("/admin")
  revalidatePath("/admin/best-sellers")
  revalidatePath("/admin/categories")
  revalidatePath("/admin/collections")
  revalidatePath("/admin/promotions")
  revalidatePath("/", "layout")
  revalidatePath("/")
  revalidatePath("/collections")
  revalidatePath("/collections/best-sellers")
  revalidatePath("/collections/diamond-rings")
  revalidatePath("/search")
  if (slug) {
    revalidatePath(`/product/${slug}`)
  }

  const dynamicSlugs = new Set<string>([
    ...categories.map((c) => slugifyCatalogSlug(c)),
    ...collectionSlugs.map((c) => slugifyCatalogSlug(c)),
  ])

  try {
    const [dbCols, dbCats] = await Promise.all([
      db.collection.findMany({ select: { slug: true } }).catch(() => []),
      (db as any).category?.findMany({ select: { slug: true } }).catch(() => []) ?? [],
    ])
    for (const c of dbCols || []) {
      if (c?.slug) dynamicSlugs.add(slugifyCatalogSlug(c.slug))
    }
    for (const c of dbCats || []) {
      if (c?.slug) dynamicSlugs.add(slugifyCatalogSlug(c.slug))
    }
  } catch {
    // Non-blocking fallback
  }

  for (const s of dynamicSlugs) {
    if (s) revalidatePath(`/collections/${s}`)
  }
}

export async function uploadProductImagesAction(formData: FormData) {
  try {
    await requireAdminSession()
    const files = formData.getAll("files") as File[]
    const validFiles = files.filter((f) => f && typeof f.size === "number" && f.size > 0)
    if (validFiles.length === 0) {
      const single = formData.get("file") as File | null
      if (single && single.size > 0) validFiles.push(single)
    }

    if (validFiles.length === 0) {
      return { success: false, error: "No image file provided." }
    }

    const uploadedUrls: string[] = []
    for (const file of validFiles) {
      const url = await uploadImageFileSafe(file)
      uploadedUrls.push(url)
    }

    return { success: true, urls: uploadedUrls }
  } catch (error: any) {
    console.error("Failed to upload product image:", error)
    return { success: false, error: String(error?.message || "Failed to upload image.") }
  }
}

export async function updateProductAction(input: UpdateProductInput) {
  try {
    await requireAdminSession()
    const service = createAdminProductService(db)
    const result = await service.updateProduct(input)

    await revalidateStorefrontAndAdmin(result.product.slug, [
      result.product.category,
      result.previousCategory,
    ])

    return {
      success: true,
      product: result.product,
    }
  } catch (error: any) {
    console.error("Failed to update product:", error)
    return {
      success: false,
      error: String(error?.message || "Failed to save product changes."),
    }
  }
}

export async function updateProductInventoryAction(input: UpdateInventoryInput) {
  try {
    await requireAdminSession()
    const service = createAdminProductService(db)
    const result = await service.updateInventory(input)

    await revalidateStorefrontAndAdmin(result.product.slug, [result.product.category])

    return {
      success: true,
      product: result.product,
    }
  } catch (error: any) {
    console.error("Failed to update product inventory:", error)
    return {
      success: false,
      error: String(error?.message || "Failed to update inventory."),
    }
  }
}

export async function toggleProductStatusAction(id: string, isActive: boolean) {
  try {
    await requireAdminSession()
    const service = createAdminProductService(db)
    const result = await service.setProductStatus(id, isActive)

    await revalidateStorefrontAndAdmin(result.product.slug, [result.product.category])

    return {
      success: true,
      product: result.product,
    }
  } catch (error: any) {
    console.error("Failed to update product status:", error)
    return {
      success: false,
      error: String(error?.message || "Failed to update product status."),
    }
  }
}

export async function updateLowStockThresholdAction(threshold: number) {
  try {
    await requireAdminSession()
    const service = createAdminProductService(db)
    const result = await service.setGlobalLowStockThreshold(threshold)
    revalidatePath("/admin/products")
    return {
      success: true,
      lowStockThreshold: result.lowStockThreshold,
    }
  } catch (error: any) {
    console.error("Failed to update low-stock threshold:", error)
    return {
      success: false,
      error: String(error?.message || "Failed to update low-stock threshold."),
    }
  }
}

export async function createProductAction(formData: FormData) {
  await requireAdminSession()
  const name = (formData.get("name") as string || "").trim()
  const nameEs = (formData.get("nameEs") as string || "").trim()
  const description = (formData.get("description") as string || "").trim()
  const descriptionEs = (formData.get("descriptionEs") as string || "").trim()
  const priceRaw = formData.get("price") as string
  const comparePriceRaw = formData.get("comparePrice") as string
  const metalColor = (formData.get("metalColor") as string || formData.get("metalType") as string || "Yellow Gold").trim()
  const material = (formData.get("material") as string || formData.get("karat") as string || "").trim()
  const stoneType = (formData.get("stoneType") as string || "none").trim()
  const category = normalizeCategory(formData.get("category") as string)
  const skuInput = (formData.get("sku") as string || "").trim()
  const weightRaw = formData.get("weight") as string
  const lengthRaw = formData.get("length") as string
  const sizesRaw = formData.get("sizes") as string
  const stockMode = (formData.get("stockMode") as string || "limited").trim()
  const inventoryQtyRaw = formData.get("inventoryQty") ?? "1"
  const isActiveRaw = formData.get("isActive")
  const isActive = isActiveRaw === null ? true : isActiveRaw === "true" || isActiveRaw === "on"

  const hasVariantsRaw = formData.get("hasVariants")
  const hasVariants = hasVariantsRaw === "true" || hasVariantsRaw === "on"
  const variantType = (formData.get("variantType") as string || "length").trim()
  const variantsJson = formData.get("variantsJson") as string | null
  const collectionIdsJson = formData.get("collectionIdsJson") as string | null

  let collectionIds: string[] = []
  if (collectionIdsJson) {
    try {
      const parsed = JSON.parse(collectionIdsJson)
      if (Array.isArray(parsed)) {
        collectionIds = parsed.map((id) => String(id || "").trim()).filter(Boolean)
      }
    } catch {
      collectionIds = []
    }
  } else {
    const rawIds = formData.getAll("collectionIds") as string[]
    collectionIds = rawIds.map((id) => String(id || "").trim()).filter(Boolean)
  }

  const imageFile = formData.get("image") as File | null
  const imageUrlsRaw = formData.get("imageUrls") as string | null

  const uploadedUrls: string[] = parseImagesList(imageUrlsRaw)
  if (imageFile && imageFile.size > 0) {
    const fileUrl = await uploadImageFileSafe(imageFile)
    uploadedUrls.unshift(fileUrl)
  }

  if (!name || !category || uploadedUrls.length === 0) {
    throw new Error("Missing required fields (Name, Category, and at least one Image are required).")
  }

  const service = createAdminProductService(db)
  const result = await service.createProduct({
    name,
    nameEs: nameEs || null,
    description,
    descriptionEs: descriptionEs || null,
    sku: skuInput || null,
    category,
    collectionIds,
    price: priceRaw,
    comparePrice: comparePriceRaw || null,
    images: uploadedUrls,
    material: material || null,
    karat: material || null,
    metalColor,
    metalType: metalColor,
    stoneType,
    weight: weightRaw || null,
    length: lengthRaw || null,
    sizes: sizesRaw || null,
    isActive,
    stockMode,
    inventoryQty: inventoryQtyRaw as string,
    hasVariants,
    variantType,
    variants: variantsJson,
  })

  await revalidateStorefrontAndAdmin(result.product.slug, [result.product.category])
  redirect("/admin/products")
}

export async function deleteProductAction(id: string) {
  try {
    await requireAdminSession()
    const existing = await db.product.findUnique({ where: { id } })
    if (!existing) {
      return { success: false, error: "Product not found." }
    }

    // Check for active orders linked to this product comparing in lowercase
    const linkedItems = await db.orderItem.findMany({
      where: { productId: id },
      include: { order: true },
    })

    const hasActiveOrders = linkedItems.some((item) => {
      if (!item.order) return false
      const s = item.order.status.toLowerCase()
      return s !== "completed" && s !== "cancelled" && s !== "delivered" && s !== "refunded"
    })

    if (hasActiveOrders) {
      return {
        success: false,
        error: "Cannot delete product: It is linked to active (pending or processing) orders.",
      }
    }

    try {
      await db.product.delete({
        where: { id },
      })
    } catch {
      // Soft Delete fallback
      await db.product.update({
        where: { id },
        data: {
          isActive: false,
          slug: `deleted-${id}-${Date.now()}`,
        },
      })
    }

    await revalidateStorefrontAndAdmin(existing.slug, [existing.category])
    return { success: true }
  } catch (error: any) {
    console.error("Failed to delete product:", error)
    return {
      success: false,
      error: String(error?.message || "Database exception occurred."),
    }
  }
}
