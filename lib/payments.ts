// Shared by webhook, cancellation and authenticated admin reconciliation.
// Database + Stripe are injected so tests execute this exact production logic.
import {
  CATALOG_METADATA_SETTINGS_ID,
  computeAggregateProductStateFromVariants,
  parseCatalogMetadata,
  serializeCatalogMetadata,
} from './inventory'
import {
  isPrismaOrDatabaseError,
  probeProductVariantTable,
  probeSiteSettingsTable,
} from './db-errors'

export function validateSize(product: any, size?: string, variantId?: string) {
  if (Array.isArray(product?.variants) && product.variants.length > 0) {
    const activeVars = product.variants.filter((v: any) => v && v.isActive !== false)
    const matched = activeVars.find((v: any) => {
      if (variantId && v.id === variantId) return true
      if (size && String(v.size).trim().toLowerCase() === String(size).trim().toLowerCase()) return true
      return false
    })
    if (!matched) throw new Error('Select an available size.')
    return
  }
  let sizes: unknown = []
  try { sizes = product.sizes ? JSON.parse(product.sizes) : [] }
  catch { throw new Error('Product size configuration is invalid.') }
  if (!Array.isArray(sizes)) throw new Error('Product size configuration is invalid.')
  if (sizes.length && (!size || !sizes.includes(size))) throw new Error('Select an available size.')
  if (!sizes.length && size) throw new Error('This product has no selectable sizes.')
}

export function isStripeTaxSession(session: any): boolean {
  return Boolean(
    session?.metadata?.taxMode === 'stripe_tax' ||
    session?.automatic_tax?.enabled === true ||
    session?.automatic_tax?.status === 'complete' ||
    (session?.total_details?.amount_tax !== undefined && session?.total_details?.amount_tax > 0 && session?.shipping_cost?.amount_subtotal !== undefined)
  )
}

export function isSessionFinanciallyValid(order: any, session: any): boolean {
  if (!order || !session) return false
  const matchesCurrency = session.currency?.toUpperCase() === order.currency?.toUpperCase()
  if (!matchesCurrency) return false

  if (isStripeTaxSession(session)) {
    // 1. Conciliar artículos por separado si está presente en el desglose de Stripe
    const expectedItemsCents = Math.round((order.subtotal || 0) * 100)
    if (session.amount_subtotal !== undefined && session.amount_subtotal !== expectedItemsCents) {
      return false
    }

    // 2. Conciliar descuento por separado si está presente
    const expectedDiscountCents = Math.round((order.discount || 0) * 100)
    if (session.total_details?.amount_discount !== undefined &&
        session.total_details.amount_discount !== expectedDiscountCents) {
      return false
    }

    // 3. Validar los $25 de tarifa base de envío contra shipping_cost.amount_subtotal (no amount_total, que incluye impuestos)
    const expectedShippingCents = Math.round((order.shipping || 0) * 100)
    if (session.shipping_cost?.amount_subtotal !== undefined &&
        session.shipping_cost.amount_subtotal !== expectedShippingCents) {
      return false
    }

    // 4. Conciliar impuesto final y total definitivo
    const expectedBaseCents = Math.round(((order.subtotal || 0) - (order.discount || 0) + (order.shipping || 0)) * 100)
    const stripeTaxCents = session.total_details?.amount_tax ?? 0
    return session.amount_total === expectedBaseCents + stripeTaxCents
  }

  // Validación antigua del total fijo exclusivamente para sesiones del flujo anterior
  return session.amount_total === Math.round(order.total * 100)
}

export function assertSession(order: any, session: any) {
  if (!order ||
      (order.stripeSessionId && order.stripeSessionId !== session.id) ||
      session.client_reference_id !== order.id ||
      session.metadata?.orderId !== order.id ||
      !isSessionFinanciallyValid(order, session)) {
    throw new Error('Checkout session does not match the stored order.')
  }
}

export function createPaymentService(db: any, stripe: any) {
  async function atomic(work: (tx: any) => Promise<any>) {
    for (let attempt = 0; ; attempt++) {
      try { return await db.$transaction(work, { isolationLevel: 'Serializable' }) }
      catch (e: any) {
        if (e.code !== 'P2034' || attempt >= 4) throw e
      }
    }
  }
  function parseItemOptions(item: any): Record<string, any> {
    if (!item?.options) return {}
    try {
      const parsed = typeof item.options === 'string' ? JSON.parse(item.options) : item.options
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }

  interface RestockCapabilities {
    hasProductVariantTable: boolean
    hasSiteSettingsTable: boolean
  }

  async function probeRestockCapabilities(): Promise<RestockCapabilities> {
    const [hasProductVariantTable, hasSiteSettingsTable] = await Promise.all([
      probeProductVariantTable(db),
      probeSiteSettingsTable(db),
    ])
    return { hasProductVariantTable, hasSiteSettingsTable }
  }

  async function shouldRestockItem(tx: any, item: any, caps: RestockCapabilities): Promise<boolean> {
    if (!item || !item.productId) return false
    const opts = parseItemOptions(item)
    if (opts.stockMode === 'unlimited') return false

    if (
      opts.variantId &&
      caps.hasProductVariantTable &&
      tx.productVariant &&
      typeof tx.productVariant.findUnique === 'function'
    ) {
      const currentVariant = await tx.productVariant.findUnique({ where: { id: opts.variantId } })
      if (currentVariant && typeof currentVariant.inventoryQty === 'number' && currentVariant.inventoryQty < 0) {
        return false
      }
      if (currentVariant) return true
    }

    if (tx.product && typeof tx.product.findUnique === 'function') {
      const currentProduct = await tx.product.findUnique({ where: { id: item.productId } })
      if (!opts.variantId && currentProduct && typeof currentProduct.inventoryQty === 'number' && currentProduct.inventoryQty < 0) {
        return false
      }
    }
    return true
  }

  async function restockOrderItem(tx: any, item: any, caps: RestockCapabilities) {
    if (!(await shouldRestockItem(tx, item, caps))) return
    const opts = parseItemOptions(item)

    if (opts.variantId) {
      let updatedVariantInTable = false
      if (
        caps.hasProductVariantTable &&
        tx.productVariant &&
        typeof tx.productVariant.updateMany === 'function'
      ) {
        const res = await tx.productVariant.updateMany({
          where: { id: opts.variantId, inventoryQty: { gte: 0 } },
          data: { inventoryQty: { increment: item.quantity } },
        })
        updatedVariantInTable = res.count > 0
      }

      // Sync CatalogMetadataStore in SiteSettings if present (table probed outside tx)
      if (
        caps.hasSiteSettingsTable &&
        tx.siteSettings &&
        typeof tx.siteSettings.findUnique === 'function' &&
        typeof tx.siteSettings.upsert === 'function'
      ) {
        const row = await tx.siteSettings.findUnique({ where: { id: CATALOG_METADATA_SETTINGS_ID } })
        const metaStore = parseCatalogMetadata(row?.shippingInfo)
        const prodMeta = metaStore.products[item.productId]
        if (prodMeta && Array.isArray(prodMeta.variants)) {
          prodMeta.variants = prodMeta.variants.map((v: any) => {
            if (v.id === opts.variantId && typeof v.inventoryQty === 'number' && v.inventoryQty >= 0) {
              return { ...v, inventoryQty: v.inventoryQty + item.quantity }
            }
            return v
          })
          const serialized = serializeCatalogMetadata(metaStore)
          await tx.siteSettings.upsert({
            where: { id: CATALOG_METADATA_SETTINGS_ID },
            update: { shippingInfo: serialized },
            create: {
              id: CATALOG_METADATA_SETTINGS_ID,
              siteName: 'M&G Jewelry Catalog Metadata',
              shippingInfo: serialized,
            },
          })
          if (tx.product && typeof tx.product.update === 'function') {
            const agg = computeAggregateProductStateFromVariants(prodMeta.variants)
            await tx.product.update({
              where: { id: item.productId },
              data: { inventoryQty: agg.inventoryQty },
            })
            return
          }
        }
      }

      if (
        updatedVariantInTable &&
        caps.hasProductVariantTable &&
        tx.productVariant &&
        typeof tx.productVariant.findMany === 'function' &&
        tx.product &&
        typeof tx.product.update === 'function'
      ) {
        const allVars = await tx.productVariant.findMany({ where: { productId: item.productId } })
        if (Array.isArray(allVars) && allVars.length > 0) {
          const agg = computeAggregateProductStateFromVariants(allVars as any)
          await tx.product.update({
            where: { id: item.productId },
            data: { inventoryQty: agg.inventoryQty },
          })
          return
        }
      }
    }

    await tx.product.update({
      where: { id: item.productId },
      data: { inventoryQty: { increment: item.quantity } },
    })
  }

  async function release(tx: any, order: any, reason?: string, caps: RestockCapabilities = { hasProductVariantTable: false, hasSiteSettingsTable: false }) {
    const data: any = { reservationStatus: 'released', paymentStatus: 'failed', status: 'cancelled' }
    if (reason) data.notes = reason
    const changed = await tx.order.updateMany({
      where: { id: order.id, reservationStatus: 'reserved', paymentStatus: 'pending' },
      data,
    })
    if (!changed.count) return { released: false, count: 0 }
    for (const item of order.items) {
      await restockOrderItem(tx, item, caps)
    }
    await tx.transaction.updateMany({ where: { orderId: order.id, provider: 'stripe', status: 'pending' }, data: { status: 'failed' } })
    return { released: true, count: changed.count }
  }
  async function applySession(
    tx: any,
    session: any,
    releaseAllowed = false,
    reason?: string,
    caps: RestockCapabilities = { hasProductVariantTable: false, hasSiteSettingsTable: false }
  ) {
    const order = await tx.order.findUnique({ where: { stripeSessionId: session.id }, include: { items: true } })
    assertSession(order, session)
    const paid = session.payment_status === 'paid' || (session.payment_status === 'no_payment_required' && session.amount_total === 0)
    if (paid) {
      const isStripeTax = isStripeTaxSession(session)
      const finalTotalDollars = session.amount_total / 100

      // Para Stripe Tax, guarda el impuesto definitivo de Stripe.
      // Para sesiones del flujo anterior, conserva su impuesto guardado.
      const finalTaxDollars = isStripeTax
        ? (session.total_details?.amount_tax ?? 0) / 100
        : (order.tax ?? 0)

      // Dirección definitiva de entrega desde Stripe
      let finalShippingAddress = order.shippingAddress
      const stripeShipping = session.shipping_details || session.customer_details
      if (stripeShipping?.address) {
        const addr = stripeShipping.address
        let existingObj: any = {}
        try { existingObj = JSON.parse(order.shippingAddress || '{}') } catch {}
        finalShippingAddress = JSON.stringify({
          street: addr.line1 || existingObj.street || '',
          apt: addr.line2 || existingObj.apt || null,
          city: addr.city || existingObj.city || '',
          state: addr.state || existingObj.state || '',
          zip: addr.postal_code || existingObj.zip || '',
          country: addr.country || existingObj.country || 'US',
          name: stripeShipping.name || existingObj.name || order.customerName,
        })
      }

      if (['paid', 'refunded', 'partially_refunded'].includes(order.paymentStatus)) {
        // Idempotently ensure transaction exists even if order was already confirmed or refunded
        const existingTx = await tx.transaction.findFirst({
          where: { orderId: order.id, provider: 'stripe', providerId: session.id },
        })
        if (!existingTx) {
          const targetStatus = (order.paymentStatus === 'refunded' || order.paymentStatus === 'partially_refunded')
            ? order.paymentStatus
            : 'succeeded'
          await tx.transaction.create({
            data: {
              orderId: order.id,
              provider: 'stripe',
              providerId: session.id,
              status: targetStatus,
              amount: finalTotalDollars,
              currency: order.currency || 'USD',
              metadata: JSON.stringify({
                sessionId: session.id,
                orderNumber: order.orderNumber,
                paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
                recoveredAt: new Date().toISOString(),
              }),
            },
          })
        }
        return
      }

      if (order.reservationStatus !== 'reserved') throw new Error('Paid order has no active reservation; manual reconciliation required.')
      const changed = await tx.order.updateMany({
        where: { id: order.id, paymentStatus: 'pending', reservationStatus: 'reserved' },
        data: {
          paymentStatus: 'paid',
          reservationStatus: 'consumed',
          status: 'processing',
          stripePaymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
          total: finalTotalDollars,
          tax: finalTaxDollars,
          shippingAddress: finalShippingAddress,
        },
      })

      if (changed.count) {
        const txUpdated = await tx.transaction.updateMany({
          where: { orderId: order.id, provider: 'stripe', providerId: session.id },
          data: { status: 'succeeded', amount: finalTotalDollars },
        })
        if (txUpdated.count === 0) {
          const existingTx = await tx.transaction.findFirst({
            where: { orderId: order.id, provider: 'stripe', providerId: session.id },
          })
          if (!existingTx) {
            await tx.transaction.create({
              data: {
                orderId: order.id,
                provider: 'stripe',
                providerId: session.id,
                status: 'succeeded',
                amount: finalTotalDollars,
                currency: order.currency || 'USD',
                metadata: JSON.stringify({
                  sessionId: session.id,
                  orderNumber: order.orderNumber,
                  paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
                  recoveredAt: new Date().toISOString(),
                }),
              },
            })
          }
        }
      }
    } else if (releaseAllowed) {
      await release(tx, order, reason, caps)
    }
  }
  async function processEvent(event: any) {
    const supported = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired', 'payment_intent.payment_failed', 'charge.refunded']
    if (!supported.includes(event.type)) return
    if (!event.id) throw new Error('Missing event ID')
    // Fetch authoritative current state before opening a short database transaction.
    let session: any
    let charge: any
    let asyncFailed = false
    if (event.type.startsWith('checkout.session.')) session = await stripe.checkout.sessions.retrieve(event.data.object.id)
    if (event.type === 'charge.refunded') charge = await stripe.charges.retrieve(event.data.object.id)
    if (session && event.type === 'checkout.session.async_payment_failed' && session.payment_status === 'unpaid' && session.status === 'complete') {
      const id = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id
      const intent = id ? await stripe.paymentIntents.retrieve(id) : null
      asyncFailed = intent?.status === 'requires_payment_method' || intent?.status === 'canceled'
    }
    const caps = await probeRestockCapabilities()
    try {
      await atomic(async (tx) => {
        if (await tx.stripeEvent.findUnique({ where: { id: event.id } })) return
        await tx.stripeEvent.create({ data: { id: event.id, type: event.type } })
        if (session) {
          let order = await tx.order.findUnique({ where: { stripeSessionId: session.id }, include: { items: true } })
          if (!order && session.client_reference_id) {
            // Self-healing for orphan sessions arriving via webhook
            const orphanCandidate = await tx.order.findUnique({ where: { id: session.client_reference_id }, include: { items: true } })
            if (orphanCandidate && !orphanCandidate.stripeSessionId) {
              const matchesRef = orphanCandidate.id === session.client_reference_id && session.metadata?.orderId === orphanCandidate.id
              const matchesFin = isSessionFinanciallyValid(orphanCandidate, session)
              const conflicting = await tx.order.findFirst({ where: { stripeSessionId: session.id, id: { not: orphanCandidate.id } } })
              if (matchesRef && matchesFin && !conflicting) {
                await tx.order.update({
                  where: { id: orphanCandidate.id },
                  data: {
                    stripeSessionId: session.id,
                    notes: (orphanCandidate.notes ? orphanCandidate.notes + ' | ' : '') + `Sesión huérfana ${session.id} vinculada por webhook`,
                  },
                })
                order = { ...orphanCandidate, stripeSessionId: session.id }
              }
            }
          }
          const releaseAllowed = session.status === 'expired' || asyncFailed
          const reason = asyncFailed
            ? 'Pago asíncrono fallido o rechazado'
            : (session.status === 'expired' ? 'Sesión de Stripe expirada por inactividad' : undefined)
          await applySession(tx, session, releaseAllowed, reason, caps)
        } else if (charge) {
          const intentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
          if (!intentId) throw new Error('Refund missing payment intent')
          const order = await tx.order.findUnique({ where: { stripePaymentIntentId: intentId } })
          if (!order) throw new Error('Refund order not yet reconciled; retry required.')
          if (charge.currency.toUpperCase() !== order.currency || charge.amount !== Math.round(order.total * 100)) throw new Error('Refund amount or currency mismatch')
          const refunded = Math.max(order.refundedAmount, charge.amount_refunded)
          const status = refunded >= charge.amount ? 'refunded' : 'partially_refunded'
          await tx.order.update({ where: { id: order.id }, data: { refundedAmount: refunded, paymentStatus: status } })
          await tx.transaction.updateMany({ where: { orderId: order.id, provider: 'stripe' }, data: { status } })
          // A financial refund does not imply that physical goods were returned.
        }
        // payment_intent.payment_failed is an attempt failure, never a stock release.
      })
    } catch (e: any) {
      if (e.code === 'P2002' && await db.stripeEvent.findUnique({ where: { id: event.id } })) return
      throw e
    }
  }
  async function reconcile(sessionId: string) {
    const session = await stripe.checkout.sessions.retrieve(sessionId)
    const caps = await probeRestockCapabilities()
    await atomic(tx => applySession(tx, session, session.status === 'expired', 'Cancelación voluntaria por el cliente', caps))
  }
  async function cancel(sessionId: string) {
    const order = await db.order.findUnique({ where: { stripeSessionId: sessionId } })
    let session = await stripe.checkout.sessions.retrieve(sessionId)
    assertSession(order, session)
    if (session.status === 'open') {
      try { session = await stripe.checkout.sessions.expire(sessionId) }
      catch { session = await stripe.checkout.sessions.retrieve(sessionId) }
    }
    const caps = await probeRestockCapabilities()
    await atomic(tx => applySession(tx, session, session.status === 'expired', 'Cancelación voluntaria por el cliente', caps))
    if (session.status !== 'expired') throw new Error('Payment completed or still processing. Reservation retained.')
  }
  async function releaseReservation(orderId: string, reason?: string) {
    const caps = await probeRestockCapabilities()
    return await atomic(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } })
      if (!order) return { released: false, count: 0 }
      return await release(tx, order, reason, caps)
    })
  }
  async function recoverOrphanSession(orderId: string, sessionOrId: any) {
    const session = typeof sessionOrId === 'string'
      ? await stripe.checkout.sessions.retrieve(sessionOrId)
      : sessionOrId
    const caps = await probeRestockCapabilities()

    return await atomic(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      })
      if (!order) {
        throw new Error(`Order ${orderId} not found.`)
      }

      // 1. Validar que el pedido no tenga ya OTRA sesión distinta vinculada
      if (order.stripeSessionId && order.stripeSessionId !== session.id) {
        throw new Error(`Order ${orderId} already has a different linked session: ${order.stripeSessionId}`)
      }

      // 2. Validar que no exista OTRO pedido en BD con esta misma sesión vinculada
      const conflictingOrder = await tx.order.findFirst({
        where: {
          stripeSessionId: session.id,
          id: { not: order.id },
        },
      })
      if (conflictingOrder) {
        throw new Error(`Session ${session.id} is already linked to another order: ${conflictingOrder.id}`)
      }

      // 3. Validar referencia del pedido y metadatos
      const matchesReference =
        session.client_reference_id === order.id &&
        session.metadata?.orderId === order.id
      if (!matchesReference) {
        throw new Error(`Session reference mismatch: client_reference_id (${session.client_reference_id}) or metadata.orderId (${session.metadata?.orderId}) does not match order ${order.id}`)
      }

      // 4. Validar importe y moneda con soporte para Stripe Tax
      const matchesFinancials = isSessionFinanciallyValid(order, session)
      if (!matchesFinancials) {
        throw new Error(`Session financial mismatch: amount/currency (${session.amount_total} ${session.currency}) does not match order (${Math.round(order.total * 100)} ${order.currency})`)
      }

      // 5. Vincular de forma segura order.stripeSessionId = session.id si aún no estaba vinculado
      if (!order.stripeSessionId) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            stripeSessionId: session.id,
            notes: (order.notes ? order.notes + ' | ' : '') + `Sesión huérfana ${session.id} vinculada exitosamente`,
          },
        })
        order.stripeSessionId = session.id
      }

      // 6. Evaluar estado de pago en Stripe
      const isPaid =
        session.payment_status === 'paid' ||
        (session.payment_status === 'no_payment_required' && session.amount_total === 0)

      if (isPaid) {
        try {
          await applySession(tx, session, false, undefined, caps)
          return {
            success: true,
            status: 'paid',
            reconciled: true,
            orderId: order.id,
            orderNumber: order.orderNumber,
            // Si el pago ya se hizo, evitar redirigir a una sesión ya completada en Stripe:
            // devolver la URL de confirmación de éxito de la tienda.
            redirectUrl: `/checkout/success?session_id=${session.id}`,
          }
        } catch (reconcileErr: any) {
          console.error(`[Orphan Recovery] Reconciliation failed for order ${order.id}:`, reconcileErr?.message || reconcileErr)
          if (isPrismaOrDatabaseError(reconcileErr)) {
            // Do not execute any further queries inside an aborted PostgreSQL transaction (25P02)
            throw reconcileErr
          }
          await tx.order.update({
            where: { id: order.id },
            data: {
              notes: (order.notes ? order.notes + ' | ' : '') + `Conciliación fallida: ${reconcileErr?.message || 'Error desconocido'}. Pendiente de revisión manual.`,
            },
          })
          return {
            success: false,
            status: 'review_required',
            reconciled: false,
            error: 'El pago no pudo ser confirmado automáticamente. El pedido ha sido puesto en revisión administrativa.',
            orderId: order.id,
            orderNumber: order.orderNumber,
          }
        }
      }

      if (session.status === 'open') {
        return {
          success: true,
          status: 'open',
          reconciled: false,
          url: session.url,
          orderId: order.id,
          orderNumber: order.orderNumber,
        }
      }

      if (session.status === 'expired') {
        await release(tx, order, 'Sesión huérfana vinculada pero ya expirada', caps)
        return {
          success: false,
          status: 'expired',
          reconciled: false,
          error: 'La sesión de pago en Stripe ha expirado. Por favor genera un nuevo pedido.',
          orderId: order.id,
          orderNumber: order.orderNumber,
        }
      }

      return {
        success: false,
        status: session.status,
        reconciled: false,
        error: `Estado de sesión no reconocido: ${session.status}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
      }
    })
  }

  async function registerCheckoutSession(orderId: string, session: any) {
    return await atomic(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, transactions: true },
      })
      if (!order) {
        throw new Error(`Order ${orderId} not found.`)
      }

      // Check for session ID conflict across different orders
      const conflicting = await tx.order.findFirst({
        where: { stripeSessionId: session.id, id: { not: order.id } },
      })
      if (conflicting) {
        throw new Error(`Stripe session ${session.id} is already linked to order ${conflicting.id}`)
      }

      // Validate matching financial amounts and references
      if (order.stripeSessionId && order.stripeSessionId !== session.id) {
        throw new Error(`Order ${order.id} already has a different linked session: ${order.stripeSessionId}`)
      }
      if (session.client_reference_id !== order.id || session.metadata?.orderId !== order.id) {
        throw new Error('Checkout session references do not match the stored order.')
      }
      if (!isSessionFinanciallyValid(order, session)) {
        throw new Error('Checkout session amount or currency does not match the stored order.')
      }

      // Link session if not yet linked
      if (!order.stripeSessionId) {
        await tx.order.update({
          where: { id: order.id },
          data: { stripeSessionId: session.id },
        })
        order.stripeSessionId = session.id
      }

      // Check if webhook arrived FIRST and already recorded the payment or refund
      const isPaidOrRefundedInOrder = ['paid', 'refunded', 'partially_refunded'].includes(order.paymentStatus) ||
        ['processing', 'completed', 'shipped', 'delivered'].includes(order.status)

      const isPaidInSession = session.payment_status === 'paid' ||
        (session.payment_status === 'no_payment_required' && session.amount_total === 0)

      const existingTx = await tx.transaction.findFirst({
        where: { orderId: order.id, provider: 'stripe', providerId: session.id },
      })

      if (isPaidOrRefundedInOrder || isPaidInSession) {
        // Webhook arrived first or session/order was already completed or refunded!
        // Strictly conserve the payment/refund record and its state: DO NOT downgrade to pending, DO NOT overwrite refunds!
        const targetStatus = (order.paymentStatus === 'refunded' || order.paymentStatus === 'partially_refunded')
          ? order.paymentStatus
          : (existingTx?.status === 'refunded' || existingTx?.status === 'partially_refunded')
            ? existingTx.status
            : 'succeeded'

        if (!existingTx) {
          await tx.transaction.create({
            data: {
              orderId: order.id,
              provider: 'stripe',
              providerId: session.id,
              status: targetStatus,
              amount: session.amount_total ? session.amount_total / 100 : order.total,
              currency: order.currency || 'USD',
              metadata: JSON.stringify({
                sessionId: session.id,
                orderNumber: order.orderNumber,
                stripeUrl: session.url,
                paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id,
                recoveredAt: new Date().toISOString(),
              }),
            },
          })
        } else if (existingTx.status === 'pending') {
          // Only upgrade from pending to targetStatus; never overwrite refunded or partially_refunded!
          await tx.transaction.update({
            where: { id: existingTx.id },
            data: { status: targetStatus },
          })
        }

        // If order was not yet updated to paid in DB and session is paid (and not refunded), apply session transition
        if (order.paymentStatus === 'pending' && isPaidInSession) {
          await applySession(tx, session, false)
        }

        return {
          success: true,
          alreadyPaid: true,
          status: targetStatus,
          orderId: order.id,
          orderNumber: order.orderNumber,
        }
      }

      // Normal initial checkout flow: create pending transaction idempotently if not already created
      if (!existingTx) {
        await tx.transaction.create({
          data: {
            orderId: order.id,
            provider: 'stripe',
            providerId: session.id,
            status: 'pending',
            amount: session.amount_total ? session.amount_total / 100 : order.total,
            currency: order.currency || 'USD',
            metadata: JSON.stringify({
              sessionId: session.id,
              orderNumber: order.orderNumber,
              stripeUrl: session.url,
              initiatedAt: new Date().toISOString(),
            }),
          },
        })
      }

      return {
        success: true,
        alreadyPaid: false,
        orderId: order.id,
        orderNumber: order.orderNumber,
      }
    })
  }

  async function restockOrderInventory(orderId: string, reason?: string) {
    const caps = await probeRestockCapabilities()
    return await atomic(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } })
      if (!order) throw new Error('Order not found.')
      if (order.reservationStatus === 'reserved' && order.paymentStatus === 'pending') {
        return await release(tx, order, reason || 'Inventario liberado tras cancelación', caps)
      }
      if (order.reservationStatus !== 'consumed') {
        return { restocked: false, count: 0, reason: 'Order does not have consumed inventory to restock.' }
      }
      const nextNotes = reason
        ? (order.notes ? `${order.notes} | ${reason}` : reason)
        : order.notes
      const changed = await tx.order.updateMany({
        where: { id: order.id, reservationStatus: 'consumed' },
        data: { reservationStatus: 'restocked', notes: nextNotes },
      })
      if (!changed.count) return { restocked: false, count: 0 }
      for (const item of order.items) {
        await restockOrderItem(tx, item, caps)
      }
      return { restocked: true, count: changed.count }
    })
  }

  return { processEvent, reconcile, cancel, releaseReservation, recoverOrphanSession, registerCheckoutSession, restockOrderInventory }
}

export function createWebhookHandler(getService: () => any, getStripe: () => any, getSecret: () => string | undefined) {
  return async function POST(req: Request) {
    const secret = getSecret()
    if (!secret) return Response.json({ error: 'Webhook is not configured' }, { status: 503 })
    const signature = req.headers.get('stripe-signature')
    if (!signature) return Response.json({ error: 'Missing signature' }, { status: 400 })
    let event
    try { event = getStripe().webhooks.constructEvent(await req.text(), signature, secret) }
    catch { return Response.json({ error: 'Invalid signature' }, { status: 400 }) }
    try {
      await getService().processEvent(event)
      return Response.json({ received: true })
    } catch {
      return Response.json({ error: 'Webhook processing failed; retry required' }, { status: 500 })
    }
  }
}
