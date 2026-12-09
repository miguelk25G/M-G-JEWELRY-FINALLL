"use server"

import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { put } from "@vercel/blob"
import { requireAdminSession } from "@/lib/actions/auth-helper"
import { createCategoryService, slugifyCatalogSlug } from "@/lib/catalog-taxonomy"

async function uploadCategoryImageSafe(file: File): Promise<string> {
  const safeName = (file.name || "category.jpg").replace(/[^a-zA-Z0-9._-]/g, "-")
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const blob = await put(`categories/${Date.now()}-${safeName}`, file, {
        access: "public",
      })
      if (blob?.url) return blob.url
    } catch (blobErr) {
      console.warn("[AdminCategories] Vercel Blob upload failed, using inline fallback:", blobErr)
    }
  }
  const arrayBuffer = await file.arrayBuffer()
  const base64 = Buffer.from(arrayBuffer).toString("base64")
  const mime = file.type || "image/jpeg"
  return `data:${mime};base64,${base64}`
}

function revalidateCategoryPaths(slugs: string[] = []) {
  revalidatePath("/admin/categories")
  revalidatePath("/admin/collections")
  revalidatePath("/admin/products")
  revalidatePath("/admin/products/new")
  revalidatePath("/admin/best-sellers")
  revalidatePath("/", "layout")
  revalidatePath("/")
  revalidatePath("/collections")
  revalidatePath("/search")

  for (const s of slugs) {
    const clean = slugifyCatalogSlug(s)
    if (clean) revalidatePath(`/collections/${clean}`)
  }
}

export async function createCategory(formData: FormData) {
  try {
    await requireAdminSession()
    const name = String(formData.get("name") || "").trim()
    const nameEs = String(formData.get("nameEs") || "").trim()
    const slug = slugifyCatalogSlug(String(formData.get("slug") || name))
    const description = String(formData.get("description") || "").trim()
    const descriptionEs = String(formData.get("descriptionEs") || "").trim()
    const imageUrlInput = String(formData.get("imageUrl") || "").trim()
    const imageFile = formData.get("image") as File | null
    const sortOrder = formData.get("sortOrder") as string | null
    const isActiveRaw = formData.get("isActive")
    const isFeaturedRaw = formData.get("isFeatured")

    if (!name || !slug) {
      return { success: false, error: "Category name and URL slug are required." }
    }

    let imageUrl: string | null = imageUrlInput || null
    if (imageFile && typeof imageFile.size === "number" && imageFile.size > 0) {
      imageUrl = await uploadCategoryImageSafe(imageFile)
    }

    const service = createCategoryService(db)
    const created = await service.createCategory({
      name,
      nameEs: nameEs || null,
      slug,
      description: description || null,
      descriptionEs: descriptionEs || null,
      image: imageUrl,
      isActive: isActiveRaw === null ? true : isActiveRaw === "true" || isActiveRaw === "on",
      isFeatured: isFeaturedRaw === "true" || isFeaturedRaw === "on",
      sortOrder,
    })

    revalidateCategoryPaths([created.slug])
    return { success: true, category: created }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function updateCategory(id: string, formData: FormData) {
  try {
    await requireAdminSession()
    const name = String(formData.get("name") || "").trim()
    const nameEs = String(formData.get("nameEs") || "").trim()
    const slug = slugifyCatalogSlug(String(formData.get("slug") || name))
    const description = String(formData.get("description") || "").trim()
    const descriptionEs = String(formData.get("descriptionEs") || "").trim()
    const imageUrlInput = formData.get("imageUrl") as string | null
    const imageFile = formData.get("image") as File | null
    const sortOrder = formData.get("sortOrder") as string | null
    const isActiveRaw = formData.get("isActive")
    const isFeaturedRaw = formData.get("isFeatured")

    if (!name || !slug) {
      return { success: false, error: "Category name and URL slug are required." }
    }

    let imageUrl: string | null | undefined = undefined
    if (imageFile && typeof imageFile.size === "number" && imageFile.size > 0) {
      imageUrl = await uploadCategoryImageSafe(imageFile)
    } else if (imageUrlInput !== null) {
      imageUrl = imageUrlInput.trim() || null
    }

    const service = createCategoryService(db)
    const { updated, previousSlug } = await service.updateCategory(id, {
      name,
      nameEs: nameEs || null,
      slug,
      description: description || null,
      descriptionEs: descriptionEs || null,
      image: imageUrl,
      isActive: isActiveRaw === null ? undefined : isActiveRaw === "true" || isActiveRaw === "on",
      isFeatured: isFeaturedRaw === null ? undefined : isFeaturedRaw === "true" || isFeaturedRaw === "on",
      sortOrder,
    })

    revalidateCategoryPaths([previousSlug, updated.slug])
    return { success: true, category: updated }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function toggleCategoryStatus(id: string, isActive: boolean) {
  try {
    await requireAdminSession()
    const service = createCategoryService(db)
    const updated = await service.toggleCategoryStatus(id, isActive)
    revalidateCategoryPaths([updated.slug])
    return { success: true }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function toggleCategoryFeatured(id: string, isFeatured: boolean) {
  try {
    await requireAdminSession()
    const service = createCategoryService(db)
    const updated = await service.toggleCategoryFeatured(id, isFeatured)
    revalidateCategoryPaths([updated.slug])
    return { success: true }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function deleteCategory(id: string) {
  try {
    await requireAdminSession()
    const service = createCategoryService(db)
    const { deletedSlug } = await service.deleteCategory(id)
    revalidateCategoryPaths([deletedSlug])
    return { success: true }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}
