import { CATALOG_METADATA_SETTINGS_ID } from "./inventory"

/**
 * Explicit user-facing validation error thrown during checkout
 * (e.g. insufficient stock, invalid size, unavailable product).
 * Safe to display to the customer without exposing internal DB details.
 */
export class CheckoutValidationError extends Error {
  public readonly isUserFacing = true
  public incompatibleProductId?: string
  public incompatibleCartItemId?: string

  constructor(
    message: string,
    meta?: { incompatibleProductId?: string; incompatibleCartItemId?: string }
  ) {
    super(message)
    this.name = "CheckoutValidationError"
    this.incompatibleProductId = meta?.incompatibleProductId
    this.incompatibleCartItemId = meta?.incompatibleCartItemId
  }
}

function getErrorString(err: unknown): string {
  if (!err) return ""
  if (typeof err === "string") return err
  if (typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message
  }
  return String(err)
}

function getPrismaCode(err: any): string | undefined {
  if (!err || typeof err !== "object") return undefined
  if (typeof err.code === "string") return err.code
  if (typeof err.meta?.code === "string") return err.meta.code
  return undefined
}

function getPostgresCode(err: any): string | undefined {
  if (!err || typeof err !== "object") return undefined
  if (typeof err.meta?.driverAdapterError?.cause?.originalCode === "string") {
    return err.meta.driverAdapterError.cause.originalCode
  }
  if (typeof err.meta?.code === "string" && /^[0-9A-Z]{5}$/.test(err.meta.code)) {
    return err.meta.code
  }
  if (typeof err.code === "string" && /^[0-9A-Z]{5}$/.test(err.code)) {
    return err.code
  }
  const msg = getErrorString(err)
  const match = msg.match(/PostgreSQL error code:\s*([0-9A-Z]{5})/i) || msg.match(/\b(25P02|42P01|42703|40001|40P01|23505)\b/)
  return match ? match[1].toUpperCase() : undefined
}

/**
 * Returns true if the error indicates a missing PostgreSQL table or column
 * (e.g. Prisma P2021/P2022 or PostgreSQL 42P01/42703).
 */
export function isMissingTableOrColumnError(err: unknown): boolean {
  const code = getPrismaCode(err)
  const pgCode = getPostgresCode(err)
  if (code === "P2021" || code === "P2022" || pgCode === "42P01" || pgCode === "42703") {
    return true
  }
  const msg = getErrorString(err)
  return (
    /table\s+[`"']?[\w.]+[`"']?\s+does not exist/i.test(msg) ||
    /relation\s+[`"']?[\w.]+[`"']?\s+does not exist/i.test(msg) ||
    /column\s+[`"']?[\w.]+[`"']?\s+does not exist/i.test(msg)
  )
}

/**
 * Returns true if the error is PostgreSQL 25P02 (aborted transaction state).
 */
export function isPostgresTransactionAbortedError(err: unknown): boolean {
  const pgCode = getPostgresCode(err)
  if (pgCode === "25P02") return true
  const msg = getErrorString(err)
  return /current transaction is aborted/i.test(msg)
}

/**
 * Returns true if the error originated from Prisma or PostgreSQL rather than
 * an intentional application validation check.
 */
export function isPrismaOrDatabaseError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    const msg = getErrorString(err)
    return /Invalid `?(?:prisma|tx)\./i.test(msg) || /PostgreSQL error/i.test(msg)
  }

  const name = typeof (err as any).name === "string" ? (err as any).name : ""
  if (name.startsWith("PrismaClient")) return true

  const code = getPrismaCode(err)
  if (code && /^P[12]\d{3}$/.test(code)) return true

  const pgCode = getPostgresCode(err)
  if (pgCode) return true

  if (isMissingTableOrColumnError(err) || isPostgresTransactionAbortedError(err)) {
    return true
  }

  const msg = getErrorString(err)
  return (
    /Invalid `?(?:prisma|tx)\./i.test(msg) ||
    /PostgreSQL error/i.test(msg) ||
    /ConnectorError/i.test(msg) ||
    /Can't reach database server/i.test(msg) ||
    /Transaction already closed/i.test(msg)
  )
}

/**
 * Formats an error for secure server-side logging without including
 * customer PII (names, emails, phones, addresses).
 */
export function formatSafeServerErrorLog(err: unknown): Record<string, unknown> {
  const rawMsg = getErrorString(err)
  // Strip any accidental email patterns from error messages
  const redactedMsg = rawMsg
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .slice(0, 600)

  return {
    name: typeof (err as any)?.name === "string" ? (err as any).name : "Error",
    prismaCode: getPrismaCode(err) ?? null,
    pgCode: getPostgresCode(err) ?? null,
    model: typeof (err as any)?.meta?.modelName === "string" ? (err as any).meta.modelName : null,
    table: typeof (err as any)?.meta?.table === "string" ? (err as any).meta.table : null,
    message: redactedMsg,
  }
}

const DEFAULT_CUSTOMER_CHECKOUT_ERROR =
  "No pudimos procesar tu checkout en este momento. Por favor intenta nuevamente en unos momentos o contacta a nuestro equipo de soporte."

/**
 * Ensures customers NEVER see raw Prisma invocations, SQL, PostgreSQL error codes
 * (such as 25P02 or 42P01), table names, or stack traces.
 * Preserves deliberate business validation messages (stock, sizes, availability).
 */
export function sanitizeCustomerCheckoutError(
  err: unknown,
  fallbackMessage: string = DEFAULT_CUSTOMER_CHECKOUT_ERROR
): string {
  if (!err) return fallbackMessage

  if (err instanceof CheckoutValidationError || (err as any)?.isUserFacing === true) {
    return getErrorString(err) || fallbackMessage
  }

  if (isPrismaOrDatabaseError(err)) {
    return fallbackMessage
  }

  const msg = getErrorString(err).trim()
  if (!msg) return fallbackMessage

  // Reject messages that look like internal/SQL/stack/credential errors
  if (
    /prisma|postgres|sqlstate|syntax error|relation "|column "|ECONN|ETIMEDOUT|ENOTFOUND|stack|SELECT |INSERT |UPDATE |DELETE /i.test(
      msg
    )
  ) {
    return fallbackMessage
  }

  // Known safe domain validation error messages (from validateSize or business checks)
  const isKnownSafeDomainMessage =
    msg.startsWith("El producto") ||
    msg.startsWith("La variante") ||
    msg.startsWith("La talla") ||
    msg.startsWith("Por favor selecciona") ||
    msg.startsWith("No hay inventario suficiente") ||
    msg.startsWith("Select an available size") ||
    msg.startsWith("This product has no selectable sizes") ||
    msg.startsWith("Product size configuration is invalid") ||
    msg.startsWith("Los envíos fuera de EE. UU.") ||
    msg.startsWith("Tu carrito") ||
    msg.startsWith("Cantidades de producto") ||
    msg.startsWith("El código") ||
    msg.startsWith("Este código")

  return isKnownSafeDomainMessage ? msg : fallbackMessage
}

/**
 * Probes whether the `ProductVariant` table is present and queryable.
 * MUST be executed OUTSIDE any PostgreSQL `$transaction` block so that
 * a missing-table error (`42P01` / `P2021`) never aborts an active transaction.
 */
export async function probeProductVariantTable(db: any, productIds?: string[]): Promise<boolean> {
  if (!db?.productVariant || typeof db.productVariant.findMany !== "function") {
    return false
  }
  try {
    await db.productVariant.findMany({
      where:
        productIds && productIds.length > 0
          ? { productId: { in: productIds } }
          : { productId: "__schema_probe__" },
      take: 1,
    })
    return true
  } catch (err) {
    if (isMissingTableOrColumnError(err)) {
      console.warn(
        "[DB Schema] public.ProductVariant table is missing; falling back to catalog metadata outside transaction.",
        formatSafeServerErrorLog(err)
      )
      return false
    }
    throw err
  }
}

/**
 * Probes whether the `SiteSettings` table is present and queryable.
 * MUST be executed OUTSIDE any PostgreSQL `$transaction` block.
 */
export async function probeSiteSettingsTable(db: any): Promise<boolean> {
  if (!db?.siteSettings || typeof db.siteSettings.findUnique !== "function") {
    return false
  }
  try {
    await db.siteSettings.findUnique({
      where: { id: CATALOG_METADATA_SETTINGS_ID },
    })
    return true
  } catch (err) {
    if (isMissingTableOrColumnError(err)) {
      console.warn(
        "[DB Schema] public.SiteSettings table is unavailable; skipping catalog metadata inside transaction.",
        formatSafeServerErrorLog(err)
      )
      return false
    }
    throw err
  }
}
