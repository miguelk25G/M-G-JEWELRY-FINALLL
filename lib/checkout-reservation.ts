import { calculateOrderTotals, type OrderPricingBreakdown } from "@/lib/config/pricing"
import { validateSize } from "@/lib/payments"
import {
  CATALOG_METADATA_SETTINGS_ID,
  type ProductVariantRecord,
  coerceVariantRecord,
  computeAggregateProductStateFromVariants,
  isUnlimitedStock,
  normalizeVariantType,
  parseCatalogMetadata,
  resolveProductVariant,
  serializeCatalogMetadata,
} from "@/lib/inventory"
import {
  CheckoutValidationError,
  probeProductVariantTable,
  probeSiteSettingsTable,
} from "@/lib/db-errors"

export interface ReservationCartItemInput {
  productId: string
  variantId?: string
  quantity: number
  size?: string
  sku?: string
  weight?: number | null
  id?: string
}

export interface ReserveCheckoutOrderParams {
  cartItems: ReservationCartItemInput[]
  customerName: string
  email: string
  phone: string | null
  shippingAddressObj: {
    street: string
    apt: string | null
    city: string
    state: string
    zip: string
    country: string
  }
  appliedPromoCode: string
}

export interface VerifiedCheckoutItem {
  product: any
  variantId?: string
  variantType?: string
  sku?: string
  weight?: number | null
  comparePrice?: number | null
  quantity: number
  size?: string
  unitPrice: number
  stockMode: "limited" | "unlimited"
}

export interface ReserveCheckoutOrderResult {
  order: any
  verifiedItems: VerifiedCheckoutItem[]
  pricing: OrderPricingBreakdown
  validPromoCode: string
  usedProductVariantTable: boolean
}

/**
 * Reserves inventory atomically and creates the pending order inside a PostgreSQL transaction.
 *
 * CRITICAL POSTGRESQL SAFETY RULE:
 * Optional/migratable tables (`ProductVariant`, `SiteSettings`) are probed strictly OUTSIDE
 * `db.$transaction(...)`. Inside the transaction block, NO database query error is ever
 * swallowed with a catch-and-continue block, guaranteeing PostgreSQL never enters the
 * `25P02` ("current transaction is aborted") state with subsequent queries still running.
 */
export async function reserveCheckoutInventoryAndCreateOrder(
  db: any,
  params: ReserveCheckoutOrderParams
): Promise<ReserveCheckoutOrderResult> {
  const { cartItems, customerName, email, phone, shippingAddressObj, appliedPromoCode } = params
  const productIds = Array.from(new Set(cartItems.map((item) => item.productId).filter(Boolean)))

  // Probe schema capabilities OUTSIDE the transaction so missing tables (42P01 / P2021)
  // never abort the PostgreSQL transaction block.
  const hasSiteSettingsTable = await probeSiteSettingsTable(db)
  const hasProductVariantTable = await probeProductVariantTable(db, productIds)

  const result = await db.$transaction(async (tx: any) => {
    const dbProducts = await tx.product.findMany({
      where: { id: { in: productIds } },
    })

    const productMap = new Map<string, any>(dbProducts.map((p: any) => [p.id, p]))
    const verifiedItems: VerifiedCheckoutItem[] = []
    let rawSubtotal = 0

    // Load extended catalog metadata inside tx ONLY when table was confirmed available
    let metaStore = { lowStockThreshold: 3, products: {} as Record<string, any> }
    let metaStoreModified = false
    if (hasSiteSettingsTable && tx.siteSettings && typeof tx.siteSettings.findUnique === "function") {
      const metaRow = await tx.siteSettings.findUnique({
        where: { id: CATALOG_METADATA_SETTINGS_ID },
      })
      metaStore = parseCatalogMetadata(metaRow?.shippingInfo)
    }

    // Load relational variants inside tx ONLY when public.ProductVariant was confirmed available
    const dbVariantsByProduct = new Map<string, ProductVariantRecord[]>()
    if (hasProductVariantTable && tx.productVariant && typeof tx.productVariant.findMany === "function") {
      const allDbVars = await tx.productVariant.findMany({
        where: { productId: { in: productIds } },
        orderBy: { sortOrder: "asc" },
      })
      if (Array.isArray(allDbVars)) {
        for (const row of allDbVars) {
          const list = dbVariantsByProduct.get(row.productId) || []
          list.push(coerceVariantRecord(row, list.length, row.variantType || "length"))
          dbVariantsByProduct.set(row.productId, list)
        }
      }
    }

    for (const item of cartItems) {
      const product = productMap.get(item.productId)
      if (!product || !product.isActive) {
        throw new CheckoutValidationError(`El producto seleccionado ya no está disponible.`)
      }

      const prodMeta = metaStore.products[product.id] || {}
      const dbVars = dbVariantsByProduct.get(product.id) || []
      const metaVars =
        prodMeta.hasVariants && Array.isArray(prodMeta.variants)
          ? prodMeta.variants.map((v: any, idx: number) =>
              coerceVariantRecord(v, idx, normalizeVariantType(prodMeta.variantType))
            )
          : []
      const productVariants = dbVars.length > 0 ? dbVars : metaVars
      const hasStructuredVariants = Boolean(
        dbVars.length > 0 || (prodMeta.hasVariants && metaVars.length > 0)
      )

      if (hasStructuredVariants) {
        const matchedVariant = resolveProductVariant(
          productVariants,
          { variantId: item.variantId, size: item.size },
          true
        )
        if (!matchedVariant || !matchedVariant.isActive) {
          throw new CheckoutValidationError(
            `Por favor selecciona una talla o longitud disponible para "${product.name}".`,
            { incompatibleProductId: product.id, incompatibleCartItemId: item.id }
          )
        }
        if (
          item.size &&
          matchedVariant.size.trim().toLowerCase() !== String(item.size).trim().toLowerCase()
        ) {
          throw new CheckoutValidationError(
            `La talla o longitud "${item.size}" no coincide con la variante seleccionada para "${product.name}".`
          )
        }

        const unitPrice = matchedVariant.price
        if (
          product.currency.toUpperCase() !== "USD" ||
          !Number.isFinite(unitPrice) ||
          unitPrice <= 0
        ) {
          throw new CheckoutValidationError(
            `El precio configurado para "${product.name}" no es válido. Contacta a soporte.`
          )
        }

        const isUnlimited = isUnlimitedStock(matchedVariant.inventoryQty)

        if (isUnlimited) {
          if (hasProductVariantTable && dbVars.length > 0 && tx.productVariant?.findFirst) {
            const unlimVar = await tx.productVariant.findFirst({
              where: {
                id: matchedVariant.id,
                productId: product.id,
                isActive: true,
                inventoryQty: { lt: 0 },
              },
            })
            if (!unlimVar) {
              throw new CheckoutValidationError(
                `La variante "${matchedVariant.size}" de "${product.name}" ya no está disponible.`
              )
            }
          }
        } else {
          if (hasProductVariantTable && dbVars.length > 0 && tx.productVariant?.updateMany) {
            const varUpdate = await tx.productVariant.updateMany({
              where: {
                id: matchedVariant.id,
                productId: product.id,
                isActive: true,
                inventoryQty: { gte: item.quantity },
              },
              data: {
                inventoryQty: { decrement: item.quantity },
              },
            })
            if (varUpdate.count === 0) {
              const latestVar = tx.productVariant.findUnique
                ? await tx.productVariant.findUnique({ where: { id: matchedVariant.id } })
                : null
              const availQty =
                latestVar && latestVar.inventoryQty >= 0 ? latestVar.inventoryQty : 0
              throw new CheckoutValidationError(
                `No hay inventario suficiente para "${product.name} (${matchedVariant.size})". (Disponibles: ${availQty})`
              )
            }
          } else {
            if (matchedVariant.inventoryQty < item.quantity) {
              const availQty = Math.max(0, matchedVariant.inventoryQty)
              throw new CheckoutValidationError(
                `No hay inventario suficiente para "${product.name} (${matchedVariant.size})". (Disponibles: ${availQty})`
              )
            }
          }

          matchedVariant.inventoryQty -= item.quantity
          if (prodMeta && Array.isArray(prodMeta.variants)) {
            prodMeta.variants = prodMeta.variants.map((v: any) =>
              v.id === matchedVariant.id
                ? { ...v, inventoryQty: matchedVariant.inventoryQty }
                : v
            )
            metaStoreModified = true
          }
          const agg = computeAggregateProductStateFromVariants(productVariants)
          await tx.product.update({
            where: { id: product.id },
            data: { inventoryQty: agg.inventoryQty },
          })
        }

        rawSubtotal += unitPrice * item.quantity

        verifiedItems.push({
          product,
          variantId: matchedVariant.id,
          variantType: matchedVariant.variantType,
          sku: matchedVariant.sku || undefined,
          weight: matchedVariant.weight ?? null,
          comparePrice: matchedVariant.comparePrice ?? null,
          quantity: item.quantity,
          size: matchedVariant.size,
          unitPrice,
          stockMode: isUnlimited ? "unlimited" : "limited",
        })
        continue
      }

      try {
        validateSize(product, item.size)
      } catch (sizeErr: any) {
        throw new CheckoutValidationError(sizeErr.message, {
          incompatibleProductId: product.id,
          incompatibleCartItemId: item.id,
        })
      }

      if (
        product.currency.toUpperCase() !== "USD" ||
        !Number.isFinite(product.price) ||
        product.price <= 0
      ) {
        throw new CheckoutValidationError(
          `El precio configurado para "${product.name}" no es válido. Contacta a soporte.`
        )
      }

      const isUnlimited = isUnlimitedStock(product.inventoryQty)

      if (isUnlimited) {
        const unlimitedActive = await tx.product.findFirst({
          where: {
            id: product.id,
            isActive: true,
            inventoryQty: { lt: 0 },
          },
        })
        if (!unlimitedActive) {
          throw new CheckoutValidationError(
            `El producto "${product.name}" ya no se encuentra disponible.`
          )
        }
      } else {
        const updateResult = await tx.product.updateMany({
          where: {
            id: product.id,
            inventoryQty: { gte: item.quantity },
            isActive: true,
          },
          data: {
            inventoryQty: { decrement: item.quantity },
          },
        })

        if (updateResult.count === 0) {
          const latestProd = await tx.product.findUnique({ where: { id: product.id } })
          const availQty = latestProd && latestProd.inventoryQty >= 0 ? latestProd.inventoryQty : 0
          throw new CheckoutValidationError(
            `No hay inventario suficiente para "${product.name}". (Disponibles: ${availQty})`
          )
        }
      }

      const unitPrice = product.price
      rawSubtotal += unitPrice * item.quantity

      verifiedItems.push({
        product,
        sku: prodMeta.sku || undefined,
        weight: product.weight ?? null,
        comparePrice: product.comparePrice ?? null,
        quantity: item.quantity,
        size: item.size,
        unitPrice,
        stockMode: isUnlimited ? "unlimited" : "limited",
      })
    }

    if (
      metaStoreModified &&
      hasSiteSettingsTable &&
      tx.siteSettings &&
      typeof tx.siteSettings.upsert === "function"
    ) {
      const serialized = serializeCatalogMetadata(metaStore)
      await tx.siteSettings.upsert({
        where: { id: CATALOG_METADATA_SETTINGS_ID },
        update: { shippingInfo: serialized },
        create: {
          id: CATALOG_METADATA_SETTINGS_ID,
          siteName: "M&G Jewelry Catalog Metadata",
          shippingInfo: serialized,
        },
      })
    }

    // Validate Promo / Discount code
    let discountAmount = 0
    let validPromoCode = ""

    if (appliedPromoCode) {
      const discountRecord = await tx.discountCode.findUnique({
        where: { code: appliedPromoCode },
      })

      if (discountRecord && discountRecord.isActive) {
        const isNotExpired =
          !discountRecord.expiresAt || new Date(discountRecord.expiresAt) > new Date()
        const hasUsesLeft =
          discountRecord.maxUses === null || discountRecord.usedCount < discountRecord.maxUses

        if (isNotExpired && hasUsesLeft) {
          if (discountRecord.discountType === "percentage") {
            discountAmount = rawSubtotal * (discountRecord.discountValue / 100)
          } else {
            discountAmount = Math.min(discountRecord.discountValue, rawSubtotal)
          }
          validPromoCode = discountRecord.code

          await tx.discountCode.update({
            where: { id: discountRecord.id },
            data: { usedCount: { increment: 1 } },
          })
        }
      }
    }

    // Calculate totals using centralized pricing config
    const pricing = calculateOrderTotals({
      subtotal: rawSubtotal,
      discountAmount,
      shippingAddress: shippingAddressObj,
    })

    // Ensure customer User record exists
    let user = await tx.user.findUnique({ where: { email } })
    if (!user) {
      user = await tx.user.create({
        data: {
          email,
          name: customerName,
          role: "customer",
        },
      })
    }

    // Generate order number
    const orderNumber = `MG-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`

    // Create Order in DB
    const order = await tx.order.create({
      data: {
        orderNumber,
        customerName,
        email,
        phone,
        subtotal: pricing.rawSubtotal,
        discount: pricing.discountAmount,
        tax: pricing.tax,
        shipping: pricing.shipping,
        total: pricing.total,
        currency: "USD",
        status: "pending",
        reservationStatus: "reserved",
        shippingAddress: JSON.stringify(shippingAddressObj),
        billingAddress: JSON.stringify(shippingAddressObj),
        notes: `Stripe Checkout pending${validPromoCode ? ` | Promo: ${validPromoCode}` : ""}`,
        items: {
          create: verifiedItems.map((vi) => ({
            productId: vi.product.id,
            name: vi.product.name,
            quantity: vi.quantity,
            price: vi.unitPrice,
            size: vi.size || null,
            options: JSON.stringify({
              stockMode: vi.stockMode,
              variantId: vi.variantId || null,
              variantType: vi.variantType || null,
              size: vi.size || null,
              sku: vi.sku || null,
              weight: vi.weight ?? null,
              comparePrice: vi.comparePrice ?? null,
            }),
          })),
        },
      },
    })

    return {
      order,
      verifiedItems,
      pricing,
      validPromoCode,
    }
  })

  return {
    ...result,
    usedProductVariantTable: hasProductVariantTable,
  }
}
