"use server"

import { db } from "@/lib/db"
import { revalidatePath } from "next/cache"
import { put } from "@vercel/blob"
import { requireAdminSession } from "@/lib/actions/auth-helper"
import { createCollectionService, slugifyCatalogSlug } from "@/lib/catalog-taxonomy"

async function uploadCollectionAssetSafe(file: File, kind: "cover" | "banner"): Promise<string> {
  const safeName = (file.name || `collection-${kind}.jpg`).replace(/[^a-zA-Z0-9._-]/g, "-")
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const blob = await put(`collections/${kind}-${Date.now()}-${safeName}`, file, {
        access: "public",
      })
      if (blob?.url) return blob.url
    } catch (blobErr) {
      console.warn("[AdminCollections] Vercel Blob upload failed, using inline fallback:", blobErr)
    }
  }
  const arrayBuffer = await file.arrayBuffer()
  const base64 = Buffer.from(arrayBuffer).toString("base64")
  const mime = file.type || "image/jpeg"
  return `data:${mime};base64,${base64}`
}

function revalidateCollectionPaths(slugs: string[] = []) {
  revalidatePath("/admin/collections")
  revalidatePath("/admin/categories")
  revalidatePath("/admin/products")
  revalidatePath("/admin/products/new")
  revalidatePath("/", "layout")
  revalidatePath("/")
  revalidatePath("/collections")
  revalidatePath("/search")

  for (const s of slugs) {
    const clean = slugifyCatalogSlug(s)
    if (clean) revalidatePath(`/collections/${clean}`)
  }
}

function parseProductIdsFromFormData(formData: FormData): string[] {
  const json = formData.get("productIdsJson") as string | null
  if (json) {
    try {
      const parsed = JSON.parse(json)
      if (Array.isArray(parsed)) {
        return parsed.map((id) => String(id || "").trim()).filter(Boolean)
      }
    } catch {
      return []
    }
  }
  return (formData.getAll("productIds") as string[])
    .map((id) => String(id || "").trim())
    .filter(Boolean)
}

export async function createCollectionAction(formData: FormData) {
  try {
    await requireAdminSession()
    const name = String(formData.get("name") || "").trim()
    const nameEs = String(formData.get("nameEs") || "").trim()
    const subtitle = String(formData.get("subtitle") || "").trim()
    const subtitleEs = String(formData.get("subtitleEs") || "").trim()
    const tagline = String(formData.get("tagline") || "").trim()
    const taglineEs = String(formData.get("taglineEs") || "").trim()
    const slug = slugifyCatalogSlug(String(formData.get("slug") || name))
    const description = String(formData.get("description") || "").trim()
    const descriptionEs = String(formData.get("descriptionEs") || "").trim()
    const primaryColor = String(formData.get("primaryColor") || "").trim()
    const sortOrder = formData.get("sortOrder") as string | null
    const isActiveRaw = formData.get("isActive")
    const isFeaturedRaw = formData.get("isFeatured")

    const imageUrlInput = String(formData.get("imageUrl") || "").trim()
    const bannerUrlInput = String(formData.get("bannerImageUrl") || "").trim()
    const imageFile = formData.get("image") as File | null
    const bannerFile = formData.get("bannerImage") as File | null
    const productIds = parseProductIdsFromFormData(formData)

    if (!name || !slug) {
      return { success: false, error: "Collection name and URL slug are required." }
    }

    let coverUrl: string | null = imageUrlInput || null
    if (imageFile && typeof imageFile.size === "number" && imageFile.size > 0) {
      coverUrl = await uploadCollectionAssetSafe(imageFile, "cover")
    }

    let bannerUrl: string | null = bannerUrlInput || null
    if (bannerFile && typeof bannerFile.size === "number" && bannerFile.size > 0) {
      bannerUrl = await uploadCollectionAssetSafe(bannerFile, "banner")
    }

    const service = createCollectionService(db)
    const created = await service.createCollection({
      name,
      nameEs: nameEs || null,
      subtitle: subtitle || null,
      subtitleEs: subtitleEs || null,
      tagline: tagline || null,
      taglineEs: taglineEs || null,
      slug,
      description: description || null,
      descriptionEs: descriptionEs || null,
      image: coverUrl,
      bannerImage: bannerUrl,
      primaryColor: primaryColor || null,
      isActive: isActiveRaw === null ? true : isActiveRaw === "true" || isActiveRaw === "on",
      isFeatured: isFeaturedRaw === "true" || isFeaturedRaw === "on",
      sortOrder,
      productIds,
    })

    revalidateCollectionPaths([created?.slug || slug])
    return { success: true, collection: created }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function updateCollectionAction(id: string, formData: FormData) {
  try {
    await requireAdminSession()
    const name = String(formData.get("name") || "").trim()
    const nameEs = String(formData.get("nameEs") || "").trim()
    const subtitle = String(formData.get("subtitle") || "").trim()
    const subtitleEs = String(formData.get("subtitleEs") || "").trim()
    const tagline = String(formData.get("tagline") || "").trim()
    const taglineEs = String(formData.get("taglineEs") || "").trim()
    const slug = slugifyCatalogSlug(String(formData.get("slug") || name))
    const description = String(formData.get("description") || "").trim()
    const descriptionEs = String(formData.get("descriptionEs") || "").trim()
    const primaryColor = String(formData.get("primaryColor") || "").trim()
    const sortOrder = formData.get("sortOrder") as string | null
    const isActiveRaw = formData.get("isActive")
    const isFeaturedRaw = formData.get("isFeatured")

    const imageUrlInput = formData.get("imageUrl") as string | null
    const bannerUrlInput = formData.get("bannerImageUrl") as string | null
    const imageFile = formData.get("image") as File | null
    const bannerFile = formData.get("bannerImage") as File | null
    const productIds = parseProductIdsFromFormData(formData)

    if (!name || !slug) {
      return { success: false, error: "Collection name and URL slug are required." }
    }

    let coverUrl: string | null | undefined = undefined
    if (imageFile && typeof imageFile.size === "number" && imageFile.size > 0) {
      coverUrl = await uploadCollectionAssetSafe(imageFile, "cover")
    } else if (imageUrlInput !== null) {
      coverUrl = imageUrlInput.trim() || null
    }

    let bannerUrl: string | null | undefined = undefined
    if (bannerFile && typeof bannerFile.size === "number" && bannerFile.size > 0) {
      bannerUrl = await uploadCollectionAssetSafe(bannerFile, "banner")
    } else if (bannerUrlInput !== null) {
      bannerUrl = bannerUrlInput.trim() || null
    }

    const service = createCollectionService(db)
    const { collection, previousSlug } = await service.updateCollection(id, {
      name,
      nameEs: nameEs || null,
      subtitle: subtitle || null,
      subtitleEs: subtitleEs || null,
      tagline: tagline || null,
      taglineEs: taglineEs || null,
      slug,
      description: description || null,
      descriptionEs: descriptionEs || null,
      image: coverUrl,
      bannerImage: bannerUrl,
      primaryColor: primaryColor || null,
      isActive: isActiveRaw === null ? undefined : isActiveRaw === "true" || isActiveRaw === "on",
      isFeatured: isFeaturedRaw === null ? undefined : isFeaturedRaw === "true" || isFeaturedRaw === "on",
      sortOrder,
      productIds,
    })

    revalidateCollectionPaths([previousSlug, collection?.slug || slug])
    return { success: true, collection }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function toggleCollectionStatusAction(id: string, isActive: boolean) {
  try {
    await requireAdminSession()
    const service = createCollectionService(db)
    const updated = await service.toggleCollectionStatus(id, isActive)
    revalidateCollectionPaths([updated.slug])
    return { success: true }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function toggleCollectionFeaturedAction(id: string, isFeatured: boolean) {
  try {
    await requireAdminSession()
    const service = createCollectionService(db)
    const updated = await service.toggleCollectionFeatured(id, isFeatured)
    revalidateCollectionPaths([updated.slug])
    return { success: true }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}

export async function deleteCollectionAction(id: string) {
  try {
    await requireAdminSession()
    const service = createCollectionService(db)
    const { deletedSlug } = await service.deleteCollection(id)
    revalidateCollectionPaths([deletedSlug])
    return { success: true }
  } catch (error: any) {
    return { success: false, error: String(error?.message || error) }
  }
}
