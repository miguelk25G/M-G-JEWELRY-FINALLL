/**
 * Safe, inspect-first RAÍCES collection configuration & category migration script.
 *
 * Usage:
 *   pnpm db:configure-raices -- --dry-run
 *   pnpm db:configure-raices
 *   pnpm db:configure-raices -- --banner="https://..." --cover="https://..."
 *
 * Guarantees:
 * - Inspects the existing RAÍCES record before making any change.
 * - Reuses the existing RAÍCES record and its uploaded assets (no duplicate records, no deletions).
 * - Migrates traditional categories (chains, bracelets, earrings, necklaces, rings) into Category
 *   without deleting existing rows.
 * - Assigns ONLY existing database products (Cocora, Legado, Esencia, Fe, Cumbre, Raíz) to RAÍCES
 *   without creating placeholder products, inventing SKUs, or modifying prices.
 */

import { PrismaClient } from "@prisma/client"
import { createCollectionService } from "../lib/catalog-taxonomy"

function parseArg(prefix: string): string | null {
  const hit = process.argv.find((arg) => arg.startsWith(prefix))
  if (!hit) return null
  return hit.slice(prefix.length).trim() || null
}

async function main() {
  const dryRun = process.argv.includes("--dry-run")
  const bannerOverride = parseArg("--banner=")
  const coverOverride = parseArg("--cover=")

  const isPreview = process.env.VERCEL_ENV === "preview"
  const dbUrl = isPreview
    ? process.env.TEST_PRISMA_DATABASE_URL ||
      process.env.TEST_POSTGRES_URL ||
      process.env.TEST_DATABASE_URL
    : process.env.PRISMA_DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL

  if (!dbUrl) {
    console.error(
      isPreview
        ? "[configure-raices] SAFETY CHECK FAILED: Preview mode requires TEST_PRISMA_DATABASE_URL or TEST_POSTGRES_URL bound to mg-database-test."
        : "[configure-raices] ERROR: No database URL found. Set PRISMA_DATABASE_URL, POSTGRES_URL, or DATABASE_URL."
    )
    process.exit(1)
  }

  if (isPreview) {
    const lower = dbUrl.toLowerCase()
    if (lower.includes("prod") || lower.includes("production")) {
      console.error(
        "[configure-raices] SAFETY CHECK FAILED: Preview target database URL contains production identifier. Aborting."
      )
      process.exit(1)
    }
    const prodUrls = [
      process.env.PROD_DATABASE_URL,
      process.env.PRISMA_DATABASE_URL_PROD,
      process.env.PRODUCTION_DATABASE_URL,
      process.env.PROD_POSTGRES_URL,
    ].filter(Boolean) as string[]
    for (const pUrl of prodUrls) {
      if (dbUrl === pUrl) {
        console.error(
          "[configure-raices] SAFETY CHECK FAILED: Preview target matches production URL. Aborting."
        )
        process.exit(1)
      }
    }
    console.log("[configure-raices] Preview isolation check passed: targeting verified test database (mg-database-test).")
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: dbUrl } },
    log: ["error"],
  })

  try {
    console.log(
      `[configure-raices] Starting ${dryRun ? "DRY RUN inspection" : "configuration"} for RAÍCES collection...`
    )
    const service = createCollectionService(prisma)
    const report = await service.configureRaicesCollection({
      dryRun,
      bannerImageUrl: bannerOverride,
      coverImageUrl: coverOverride,
    })

    console.log("\n=== RAÍCES Configuration Report ===")
    console.log(`Mode:                   ${report.dryRun ? "DRY RUN (no changes written)" : "APPLIED"}`)
    console.log(`Action:                 ${report.actionTaken}`)
    console.log(`Reused existing record: ${report.reusedExistingRecord ? "YES" : "NO"}`)
    console.log(`Collection ID:          ${report.collectionId || "(will be created)"}`)
    console.log(`Public URL:             ${report.publicUrl}`)
    console.log(`Cover image preserved:  ${report.preservedCoverUrl || "(none set yet)"}`)
    console.log(`Banner 16:9 image:      ${report.bannerImageUrl || "(none set yet — upload in Admin -> Collections)"}`)
    console.log(
      `Migrated categories:    ${report.migratedCategories.length > 0 ? report.migratedCategories.join(", ") : "(none needed)"}`
    )

    console.log(`\nMatched existing products (${report.assignedProducts.length}):`)
    for (const p of report.assignedProducts) {
      const catNote =
        p.currentCategory !== p.expectedCategory
          ? ` (current category: "${p.currentCategory}", intended: "${p.expectedCategory}")`
          : ` (category: "${p.currentCategory}")`
      console.log(`  - ${p.name} [${p.slug}]${catNote} — ${p.isActive ? "Active" : "Inactive"}`)
    }

    if (report.missingIntendedProducts.length > 0) {
      console.log(
        `\nProducts not yet in database (NOT created as placeholders — will auto-appear once added & assigned):`
      )
      for (const m of report.missingIntendedProducts) {
        console.log(`  - ${m.name} (intended category: ${m.expectedCategory})`)
      }
    }

    console.log("\nDone.")
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error("[configure-raices] Failed:", err?.message || err)
  process.exit(1)
})
