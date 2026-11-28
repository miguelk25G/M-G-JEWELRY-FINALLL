import test from 'node:test'
import assert from 'node:assert/strict'
import { reserveCheckoutInventoryAndCreateOrder } from '../lib/checkout-reservation'
import { createPaymentService } from '../lib/payments'
import { createAdminOrderService } from '../lib/admin-orders'
import {
  formatSafeServerErrorLog,
  isMissingTableOrColumnError,
  isPostgresTransactionAbortedError,
  sanitizeCustomerCheckoutError,
} from '../lib/db-errors'
import {
  CATALOG_METADATA_SETTINGS_ID,
  UNLIMITED_STOCK_SENTINEL,
  serializeCatalogMetadata,
} from '../lib/inventory'
import { DEFAULT_GA_MEASUREMENT_ID, resolveGaMeasurementId } from '../lib/analytics/config'
import { trackPurchase } from '../lib/analytics/ga4'

/**
 * Strict PostgreSQL transaction simulator:
 * If ANY query inside `tx` throws a database error (like 42P01 / P2021),
 * the transaction enters the PostgreSQL `aborted` state and EVERY subsequent
 * query on `tx` immediately throws PostgreSQL error code `25P02`.
 */
function createPgSimDb(opts: { missingProductVariantTable?: boolean } = {}) {
  const missingVariantTable = Boolean(opts.missingProductVariantTable)

  let state: any = {
    products: new Map<string, any>([
      [
        'prod-regular-limited',
        {
          id: 'prod-regular-limited',
          name: '14K Cuban Link Bracelet',
          price: 850,
          comparePrice: null,
          currency: 'USD',
          isActive: true,
          inventoryQty: 5,
          weight: 14.5,
          sizes: null,
          images: '["https://example.com/bracelet.jpg"]',
        },
      ],
      [
        'prod-regular-unlimited',
        {
          id: 'prod-regular-unlimited',
          name: '18K Solitaire Diamond Ring',
          price: 1200,
          comparePrice: 1400,
          currency: 'USD',
          isActive: true,
          inventoryQty: UNLIMITED_STOCK_SENTINEL,
          weight: 4.2,
          sizes: '["6","7","8"]',
          images: '["https://example.com/ring.jpg"]',
        },
      ],
      [
        'prod-variants',
        {
          id: 'prod-variants',
          name: '10K Gold Rope Chain',
          price: 500,
          comparePrice: null,
          currency: 'USD',
          isActive: true,
          inventoryQty: 6,
          weight: null,
          sizes: null,
          images: '["https://example.com/chain.jpg"]',
        },
      ],
    ]),
    variants: new Map<string, any>([
      [
        'var-18',
        {
          id: 'var-18',
          productId: 'prod-variants',
          size: '18"',
          variantType: 'length',
          price: 500,
          comparePrice: 550,
          weight: 10.5,
          sku: 'ROPE-10K-18',
          inventoryQty: 3,
          isActive: true,
          sortOrder: 0,
        },
      ],
      [
        'var-22-unlim',
        {
          id: 'var-22-unlim',
          productId: 'prod-variants',
          size: '22"',
          variantType: 'length',
          price: 680,
          comparePrice: null,
          weight: 13.8,
          sku: 'ROPE-10K-22',
          inventoryQty: UNLIMITED_STOCK_SENTINEL,
          isActive: true,
          sortOrder: 1,
        },
      ],
    ]),
    siteSettings: new Map<string, any>([
      [
        CATALOG_METADATA_SETTINGS_ID,
        {
          id: CATALOG_METADATA_SETTINGS_ID,
          siteName: 'M&G Jewelry Catalog Metadata',
          shippingInfo: serializeCatalogMetadata({
            lowStockThreshold: 3,
            products: {
              'prod-variants': {
                hasVariants: true,
                variantType: 'length',
                variants: [
                  {
                    id: 'var-18',
                    size: '18"',
                    variantType: 'length',
                    price: 500,
                    comparePrice: 550,
                    weight: 10.5,
                    sku: 'ROPE-10K-18',
                    inventoryQty: 3,
                    stockMode: 'limited',
                    isUnlimited: false,
                    isActive: true,
                    sortOrder: 0,
                  },
                  {
                    id: 'var-22-unlim',
                    size: '22"',
                    variantType: 'length',
                    price: 680,
                    comparePrice: null,
                    weight: 13.8,
                    sku: 'ROPE-10K-22',
                    inventoryQty: UNLIMITED_STOCK_SENTINEL,
                    stockMode: 'unlimited',
                    isUnlimited: true,
                    isActive: true,
                    sortOrder: 1,
                  },
                ],
              },
            },
          }),
        },
      ],
    ]),
    discountCodes: new Map<string, any>([
      [
        'VIP10',
        {
          id: 'dc-1',
          code: 'VIP10',
          discountType: 'percentage',
          discountValue: 10,
          maxUses: 10,
          usedCount: 0,
          isActive: true,
          expiresAt: null,
        },
      ],
      [
        'SAVE50',
        {
          id: 'dc-2',
          code: 'SAVE50',
          discountType: 'fixed',
          discountValue: 50,
          maxUses: null,
          usedCount: 0,
          isActive: true,
          expiresAt: null,
        },
      ],
    ]),
    users: new Map<string, any>(),
    orders: new Map<string, any>(),
    transactions: [] as any[],
    stripeEvents: new Map<string, any>(),
    nextOrderSeq: 1,
  }

  function makeAdapter(txCtx: { inTx: boolean; aborted: boolean } | null) {
    function guardPg() {
      if (txCtx?.inTx && txCtx.aborted) {
        const err: any = new Error(
          'Invalid prisma.product.findFirst() invocation. PostgreSQL error code: 25P02. Message: current transaction is aborted, commands ignored until end of transaction block.'
        )
        err.code = '25P02'
        throw err
      }
    }

    function failDb(err: any): never {
      if (txCtx?.inTx) txCtx.aborted = true
      throw err
    }

    const matchSimple = (obj: any, where: any = {}) =>
      Object.entries(where).every(([k, v]: [string, any]) => {
        if (v && typeof v === 'object' && 'in' in v) return v.in.includes(obj[k])
        if (v && typeof v === 'object' && 'not' in v) return obj[k] !== v.not
        if (v && typeof v === 'object' && 'gte' in v) return obj[k] >= v.gte
        if (v && typeof v === 'object' && 'lt' in v) return obj[k] < v.lt
        return obj[k] === v
      })

    return {
      product: {
        findMany: async ({ where }: any) => {
          guardPg()
          return Array.from(state.products.values())
            .filter((p: any) => matchSimple(p, where))
            .map((p: any) => structuredClone(p))
        },
        findFirst: async ({ where }: any) => {
          guardPg()
          const found = Array.from(state.products.values()).find((p: any) => matchSimple(p, where))
          return found ? structuredClone(found) : null
        },
        findUnique: async ({ where }: any) => {
          guardPg()
          const found = state.products.get(where.id)
          return found ? structuredClone(found) : null
        },
        updateMany: async ({ where, data }: any) => {
          guardPg()
          let count = 0
          for (const p of state.products.values()) {
            if (matchSimple(p, where)) {
              if (data.inventoryQty?.decrement !== undefined) p.inventoryQty -= data.inventoryQty.decrement
              if (data.inventoryQty?.increment !== undefined) p.inventoryQty += data.inventoryQty.increment
              count++
            }
          }
          return { count }
        },
        update: async ({ where, data }: any) => {
          guardPg()
          const p = state.products.get(where.id)
          if (!p) failDb(Object.assign(new Error('Record not found'), { code: 'P2025' }))
          if (typeof data.inventoryQty === 'number') p.inventoryQty = data.inventoryQty
          else if (data.inventoryQty?.increment !== undefined) p.inventoryQty += data.inventoryQty.increment
          else if (data.inventoryQty?.decrement !== undefined) p.inventoryQty -= data.inventoryQty.decrement
          return structuredClone(p)
        },
      },
      productVariant: {
        findMany: async ({ where }: any = {}) => {
          guardPg()
          if (missingVariantTable) {
            const err: any = new Error(
              'Invalid `prisma.productVariant.findMany()` invocation:\nThe table `public.ProductVariant` does not exist in the current database.'
            )
            err.name = 'PrismaClientKnownRequestError'
            err.code = 'P2021'
            err.meta = { table: 'public.ProductVariant' }
            failDb(err)
          }
          return Array.from(state.variants.values())
            .filter((v: any) => matchSimple(v, where))
            .map((v: any) => structuredClone(v))
        },
        findFirst: async ({ where }: any) => {
          guardPg()
          if (missingVariantTable) {
            const err: any = new Error('The table `public.ProductVariant` does not exist in the current database.')
            err.code = 'P2021'
            failDb(err)
          }
          const found = Array.from(state.variants.values()).find((v: any) => matchSimple(v, where))
          return found ? structuredClone(found) : null
        },
        findUnique: async ({ where }: any) => {
          guardPg()
          if (missingVariantTable) {
            const err: any = new Error('The table `public.ProductVariant` does not exist in the current database.')
            err.code = 'P2021'
            failDb(err)
          }
          const found = state.variants.get(where.id)
          return found ? structuredClone(found) : null
        },
        updateMany: async ({ where, data }: any) => {
          guardPg()
          if (missingVariantTable) {
            const err: any = new Error('The table `public.ProductVariant` does not exist in the current database.')
            err.code = 'P2021'
            failDb(err)
          }
          let count = 0
          for (const v of state.variants.values()) {
            if (matchSimple(v, where)) {
              if (data.inventoryQty?.decrement !== undefined) v.inventoryQty -= data.inventoryQty.decrement
              if (data.inventoryQty?.increment !== undefined) v.inventoryQty += data.inventoryQty.increment
              count++
            }
          }
          return { count }
        },
      },
      siteSettings: {
        findUnique: async ({ where }: any) => {
          guardPg()
          const found = state.siteSettings.get(where.id)
          return found ? structuredClone(found) : null
        },
        upsert: async ({ where, update, create }: any) => {
          guardPg()
          const existing = state.siteSettings.get(where.id)
          const next = existing ? { ...existing, ...update } : { ...create }
          state.siteSettings.set(where.id, next)
          return structuredClone(next)
        },
      },
      discountCode: {
        findUnique: async ({ where }: any) => {
          guardPg()
          const found = state.discountCodes.get(where.code)
          return found ? structuredClone(found) : null
        },
        update: async ({ where, data }: any) => {
          guardPg()
          for (const dc of state.discountCodes.values()) {
            if (dc.id === where.id) {
              if (data.usedCount?.increment) dc.usedCount += data.usedCount.increment
              return structuredClone(dc)
            }
          }
          failDb(Object.assign(new Error('Discount not found'), { code: 'P2025' }))
        },
      },
      user: {
        findUnique: async ({ where }: any) => {
          guardPg()
          const found = state.users.get(where.email)
          return found ? structuredClone(found) : null
        },
        create: async ({ data }: any) => {
          guardPg()
          const u = { id: `user-${state.users.size + 1}`, ...data }
          state.users.set(data.email, u)
          return structuredClone(u)
        },
      },
      order: {
        create: async ({ data }: any) => {
          guardPg()
          const id = `order-${state.nextOrderSeq++}`
          const items = (data.items?.create || []).map((it: any, i: number) => ({
            id: `${id}-item-${i + 1}`,
            orderId: id,
            ...it,
          }))
          const order = {
            id,
            stripeSessionId: null,
            stripePaymentIntentId: null,
            paymentStatus: 'pending',
            refundedAmount: 0,
            ...data,
            items,
          }
          state.orders.set(id, order)
          return structuredClone(order)
        },
        findUnique: async ({ where }: any) => {
          guardPg()
          for (const o of state.orders.values()) {
            if ((where.id && o.id === where.id) || (where.stripeSessionId && o.stripeSessionId === where.stripeSessionId)) {
              return {
                ...structuredClone(o),
                transactions: state.transactions.filter((t: any) => t.orderId === o.id).map((t: any) => structuredClone(t)),
              }
            }
          }
          return null
        },
        findFirst: async ({ where }: any) => {
          guardPg()
          for (const o of state.orders.values()) {
            if (matchSimple(o, where)) return structuredClone(o)
          }
          return null
        },
        update: async ({ where, data }: any) => {
          guardPg()
          const o = state.orders.get(where.id)
          if (!o) failDb(Object.assign(new Error('Order not found'), { code: 'P2025' }))
          Object.assign(o, data)
          return structuredClone(o)
        },
        updateMany: async ({ where, data }: any) => {
          guardPg()
          let count = 0
          for (const o of state.orders.values()) {
            if (matchSimple(o, where)) {
              Object.assign(o, data)
              count++
            }
          }
          return { count }
        },
      },
      transaction: {
        create: async ({ data }: any) => {
          guardPg()
          const t = { id: `tx-${state.transactions.length + 1}`, ...data }
          state.transactions.push(t)
          return structuredClone(t)
        },
        findFirst: async ({ where }: any) => {
          guardPg()
          const found = state.transactions.find((t: any) => matchSimple(t, where))
          return found ? structuredClone(found) : null
        },
        update: async ({ where, data }: any) => {
          guardPg()
          const found = state.transactions.find((t: any) => t.id === where.id)
          if (!found) failDb(Object.assign(new Error('Tx not found'), { code: 'P2025' }))
          Object.assign(found, data)
          return structuredClone(found)
        },
        updateMany: async ({ where, data }: any) => {
          guardPg()
          let count = 0
          for (const t of state.transactions) {
            if (matchSimple(t, where)) {
              Object.assign(t, data)
              count++
            }
          }
          return { count }
        },
      },
      stripeEvent: {
        findUnique: async ({ where }: any) => {
          guardPg()
          return state.stripeEvents.get(where.id) || null
        },
        create: async ({ data }: any) => {
          guardPg()
          if (state.stripeEvents.has(data.id)) {
            failDb(Object.assign(new Error('Duplicate event'), { code: 'P2002' }))
          }
          state.stripeEvents.set(data.id, data)
          return data
        },
      },
    }
  }

  const rootAdapter: any = makeAdapter(null)
  rootAdapter.$transaction = async (fn: (tx: any) => Promise<any>) => {
    const snapshot = structuredClone(state)
    const txCtx = { inTx: true, aborted: false }
    const txAdapter = makeAdapter(txCtx)
    try {
      return await fn(txAdapter)
    } catch (err) {
      state = snapshot
      throw err
    }
  }

  return { db: rootAdapter, getState: () => state }
}

const baseShipping = {
  street: '100 Congress Ave',
  apt: null,
  city: 'Austin',
  state: 'TX',
  zip: '78701',
  country: 'US',
}

test('Missing public.ProductVariant table NEVER causes PostgreSQL 25P02 on regular unlimited or limited checkout', async () => {
  const { db, getState } = createPgSimDb({ missingProductVariantTable: true })

  // Exact production reproduction: regular unlimited-stock product (hits tx.product.findFirst)
  // + regular limited-stock product (hits tx.product.updateMany)
  const res = await reserveCheckoutInventoryAndCreateOrder(db, {
    cartItems: [
      { productId: 'prod-regular-unlimited', quantity: 1, size: '7' },
      { productId: 'prod-regular-limited', quantity: 2 },
    ],
    customerName: 'Jane Collector',
    email: 'jane@example.com',
    phone: '+1 5125550199',
    shippingAddressObj: baseShipping,
    appliedPromoCode: '',
  })

  assert.equal(res.usedProductVariantTable, false)
  assert.equal(res.order.status, 'pending')
  assert.equal(res.order.reservationStatus, 'reserved')
  assert.equal(res.pricing.rawSubtotal, 2900) // 1200 + 2*850
  assert.equal(res.pricing.shipping, 25)
  assert.equal(res.pricing.tax, 0) // Calculated by Stripe Tax
  assert.equal(res.pricing.total, 2925)

  // Limited product decremented 5 -> 3; unlimited stays -1
  assert.equal(getState().products.get('prod-regular-limited').inventoryQty, 3)
  assert.equal(getState().products.get('prod-regular-unlimited').inventoryQty, UNLIMITED_STOCK_SENTINEL)
})

test('Missing public.ProductVariant table falls back cleanly to metadata variants without 25P02', async () => {
  const { db, getState } = createPgSimDb({ missingProductVariantTable: true })

  const res = await reserveCheckoutInventoryAndCreateOrder(db, {
    cartItems: [
      { productId: 'prod-variants', variantId: 'var-18', size: '18"', quantity: 1 },
      { productId: 'prod-variants', variantId: 'var-22-unlim', size: '22"', quantity: 2 },
    ],
    customerName: 'Variant Buyer',
    email: 'variant@example.com',
    phone: '+1 5125550101',
    shippingAddressObj: baseShipping,
    appliedPromoCode: 'VIP10',
  })

  assert.equal(res.usedProductVariantTable, false)
  assert.equal(res.validPromoCode, 'VIP10')
  assert.equal(res.pricing.rawSubtotal, 1860) // 500 + 2*680
  assert.equal(res.pricing.discountAmount, 186) // 10%
  assert.equal(res.pricing.shipping, 25)
  assert.equal(res.pricing.total, 1699) // 1674 + 25
  assert.equal(res.verifiedItems[0].unitPrice, 500)
  assert.equal(res.verifiedItems[0].weight, 10.5)
  assert.equal(res.verifiedItems[1].unitPrice, 680)
  assert.equal(res.verifiedItems[1].weight, 13.8)
  assert.equal(getState().discountCodes.get('VIP10').usedCount, 1)
})

test('Migrated public.ProductVariant table handles variants, multiple products, limited/unlimited stock, and fixed discount', async () => {
  const { db, getState } = createPgSimDb({ missingProductVariantTable: false })

  const res = await reserveCheckoutInventoryAndCreateOrder(db, {
    cartItems: [
      { productId: 'prod-variants', variantId: 'var-18', size: '18"', quantity: 2 },
      { productId: 'prod-regular-limited', quantity: 1 },
      { productId: 'prod-regular-unlimited', size: '8', quantity: 1 },
    ],
    customerName: 'Multi Item Buyer',
    email: 'multi@example.com',
    phone: '+1 5125550102',
    shippingAddressObj: baseShipping,
    appliedPromoCode: 'SAVE50',
  })

  assert.equal(res.usedProductVariantTable, true)
  assert.equal(res.validPromoCode, 'SAVE50')
  assert.equal(res.pricing.rawSubtotal, 3050) // 2*500 + 850 + 1200
  assert.equal(res.pricing.discountAmount, 50)
  assert.equal(res.pricing.shipping, 25)
  assert.equal(res.pricing.total, 3025)
  // Variant stock decremented 3 -> 1 in ProductVariant table
  assert.equal(getState().variants.get('var-18').inventoryQty, 1)
  // Regular limited stock decremented 5 -> 4
  assert.equal(getState().products.get('prod-regular-limited').inventoryQty, 4)
  // Unlimited stock untouched
  assert.equal(getState().products.get('prod-regular-unlimited').inventoryQty, UNLIMITED_STOCK_SENTINEL)
})

test('Failed reservation rolls back all inventory and discount changes atomically', async () => {
  const { db, getState } = createPgSimDb({ missingProductVariantTable: false })

  await assert.rejects(
    () =>
      reserveCheckoutInventoryAndCreateOrder(db, {
        cartItems: [
          { productId: 'prod-regular-limited', quantity: 2 }, // would succeed
          { productId: 'prod-variants', variantId: 'var-18', size: '18"', quantity: 99 }, // exceeds stock (3)
        ],
        customerName: 'Rollback Tester',
        email: 'rollback@example.com',
        phone: null,
        shippingAddressObj: baseShipping,
        appliedPromoCode: 'VIP10',
      }),
    /No hay inventario suficiente/
  )

  // Stock and discount completely rolled back
  assert.equal(getState().products.get('prod-regular-limited').inventoryQty, 5)
  assert.equal(getState().variants.get('var-18').inventoryQty, 3)
  assert.equal(getState().discountCodes.get('VIP10').usedCount, 0)
  assert.equal(getState().orders.size, 0)
})

test('Stripe test payment success, cancellation/restock (with & without ProductVariant table), and admin status transitions', async () => {
  // 1. Successful Stripe test payment + admin fulfillment + duplicate webhook idempotency
  const sim = createPgSimDb({ missingProductVariantTable: false })
  const res = await reserveCheckoutInventoryAndCreateOrder(sim.db, {
    cartItems: [{ productId: 'prod-variants', variantId: 'var-18', size: '18"', quantity: 1 }],
    customerName: 'Paid Customer',
    email: 'paid@example.com',
    phone: '+1 5125550103',
    shippingAddressObj: baseShipping,
    appliedPromoCode: '',
  })

  const paidSession: any = {
    id: 'cs_test_paid_1',
    client_reference_id: res.order.id,
    metadata: { orderId: res.order.id, taxMode: 'stripe_tax' },
    automatic_tax: { enabled: true, status: 'complete' },
    amount_subtotal: 50000,
    shipping_cost: { amount_subtotal: 2500 },
    total_details: { amount_discount: 0, amount_tax: 4331 },
    amount_total: 56831, // 500 + 25 + 43.31 TX tax
    currency: 'usd',
    payment_status: 'paid',
    status: 'complete',
    payment_intent: 'pi_test_paid_1',
    url: 'https://checkout.stripe.com/c/pay/cs_test_paid_1',
  }
  const fakeStripe: any = {
    checkout: {
      sessions: {
        retrieve: async () => structuredClone(paidSession),
        expire: async () => ({ ...structuredClone(paidSession), status: 'expired' }),
      },
    },
  }
  const paymentService = createPaymentService(sim.db, fakeStripe)
  await paymentService.registerCheckoutSession(res.order.id, { ...paidSession, payment_status: 'unpaid', status: 'open' })

  const evt = { id: 'evt_test_1', type: 'checkout.session.completed', data: { object: { id: 'cs_test_paid_1' } } }
  await paymentService.processEvent(evt)
  // Re-deliver same webhook -> idempotent, no duplicate transaction
  await paymentService.processEvent(evt)

  const paidOrder = sim.getState().orders.get(res.order.id)
  assert.equal(paidOrder.paymentStatus, 'paid')
  assert.equal(paidOrder.status, 'processing')
  assert.equal(paidOrder.reservationStatus, 'consumed')
  assert.equal(paidOrder.tax, 43.31)
  assert.equal(paidOrder.total, 568.31)
  assert.equal(sim.getState().transactions.filter((t: any) => t.orderId === res.order.id).length, 1)

  const adminOrderService = createAdminOrderService(sim.db, fakeStripe)
  await adminOrderService.updateOrderStatus(res.order.id, 'shipped')
  assert.equal(sim.getState().orders.get(res.order.id).status, 'shipped')

  // 2. Cancelled payment restock when ProductVariant table is missing -> ZERO 25P02 errors!
  const missingTblSim = createPgSimDb({ missingProductVariantTable: true })
  const res2 = await reserveCheckoutInventoryAndCreateOrder(missingTblSim.db, {
    cartItems: [
      { productId: 'prod-regular-limited', quantity: 2 },
      { productId: 'prod-regular-unlimited', size: '7', quantity: 1 },
    ],
    customerName: 'Cancelled Customer',
    email: 'cancel@example.com',
    phone: null,
    shippingAddressObj: baseShipping,
    appliedPromoCode: '',
  })
  assert.equal(missingTblSim.getState().products.get('prod-regular-limited').inventoryQty, 3)

  const openSession: any = {
    id: 'cs_test_cancel_1',
    client_reference_id: res2.order.id,
    metadata: { orderId: res2.order.id, taxMode: 'stripe_tax' },
    automatic_tax: { enabled: true },
    amount_subtotal: 290000,
    shipping_cost: { amount_subtotal: 2500 },
    total_details: { amount_discount: 0, amount_tax: 0 },
    amount_total: 292500,
    currency: 'usd',
    payment_status: 'unpaid',
    status: 'open',
    url: 'https://checkout.stripe.com/c/pay/cs_test_cancel_1',
  }
  const cancelStripe: any = {
    checkout: {
      sessions: {
        retrieve: async () => structuredClone(openSession),
        expire: async () => {
          openSession.status = 'expired'
          return structuredClone(openSession)
        },
      },
    },
  }
  const cancelService = createPaymentService(missingTblSim.db, cancelStripe)
  await cancelService.registerCheckoutSession(res2.order.id, openSession)
  await cancelService.cancel('cs_test_cancel_1')

  const cancelledOrder = missingTblSim.getState().orders.get(res2.order.id)
  assert.equal(cancelledOrder.status, 'cancelled')
  assert.equal(cancelledOrder.paymentStatus, 'failed')
  assert.equal(cancelledOrder.reservationStatus, 'released')
  // Limited stock restored 3 -> 5; unlimited stock stays -1
  assert.equal(missingTblSim.getState().products.get('prod-regular-limited').inventoryQty, 5)
  assert.equal(missingTblSim.getState().products.get('prod-regular-unlimited').inventoryQty, UNLIMITED_STOCK_SENTINEL)
})

test('Customer error sanitization hides Prisma/25P02/42P01 errors and strips PII from logs', () => {
  const pg25p02 = Object.assign(
    new Error(
      'Invalid prisma.product.findFirst() invocation. PostgreSQL error code: 25P02: current transaction is aborted for user@example.com'
    ),
    { name: 'PrismaClientUnknownRequestError', code: '25P02' }
  )
  const p2021 = Object.assign(
    new Error('The table `public.ProductVariant` does not exist in the current database.'),
    { name: 'PrismaClientKnownRequestError', code: 'P2021', meta: { table: 'public.ProductVariant' } }
  )

  assert.equal(isPostgresTransactionAbortedError(pg25p02), true)
  assert.equal(isMissingTableOrColumnError(p2021), true)

  const customerMsg1 = sanitizeCustomerCheckoutError(pg25p02)
  const customerMsg2 = sanitizeCustomerCheckoutError(p2021)
  assert.doesNotMatch(customerMsg1, /prisma|25P02|transaction|aborted|ProductVariant/i)
  assert.doesNotMatch(customerMsg2, /prisma|P2021|ProductVariant|database/i)

  // Deliberate stock validation error stays informative for the customer
  const stockMsg = sanitizeCustomerCheckoutError(
    new Error('No hay inventario suficiente para "14K Cuban Link Bracelet". (Disponibles: 1)')
  )
  assert.match(stockMsg, /No hay inventario suficiente/)

  // Safe server log redacts emails while keeping codes
  const safeLog = formatSafeServerErrorLog(pg25p02)
  assert.equal(safeLog.pgCode, '25P02')
  assert.doesNotMatch(String(safeLog.message), /user@example\.com/)
})

test('GA4 G-1CRZD9PPLZ is preserved and analytics failures never block checkout or purchase confirmation', () => {
  assert.equal(DEFAULT_GA_MEASUREMENT_ID, 'G-1CRZD9PPLZ')
  assert.equal(resolveGaMeasurementId(undefined), 'G-1CRZD9PPLZ')

  const session = new Map<string, string>()
  ;(globalThis as any).window = {
    location: { pathname: '/checkout/success' },
    sessionStorage: {
      getItem: (k: string) => session.get(k) ?? null,
      setItem: (k: string, v: string) => session.set(k, v),
    },
    gtag: () => {
      throw new Error('Blocked by adblocker')
    },
  }
  try {
    // Even if window.gtag throws, trackPurchase safely returns false and NEVER throws
    const sent = trackPurchase({
      verifiedPayment: true,
      transaction_id: 'MG-123456-7890',
      value: 568.31,
      tax: 43.31,
      shipping: 25,
      items: [{ item_id: 'ROPE-10K-18', item_name: '10K Gold Rope Chain', price: 500, quantity: 1 }],
    })
    assert.equal(sent, false)
  } finally {
    delete (globalThis as any).window
  }
})
