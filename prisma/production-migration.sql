-- ==============================================================================
-- M&G JEWELRY - PRODUCTION DATABASE MIGRATION
-- Target: PostgreSQL (Production Database)
-- Purpose: Additive schema updates for Stripe Checkout integration & reconciliation
-- Safety Guarantees:
--   1. Strictly additive: NO DROP COLUMN, NO DROP TABLE, NO ALTER COLUMN TYPE.
--   2. Safe defaults: all new columns provide sensible default values.
--   3. Idempotent: safe to run multiple times (uses IF NOT EXISTS).
--   4. Transactional: runs within a single BEGIN ... COMMIT block.
--
-- PRE-MIGRATION CHECKLIST:
--   [ ] 1. Create a full database backup / snapshot in Neon / AWS / cloud console.
--   [ ] 2. Ensure application deployment is ready to handle new schema fields.
--   [ ] 3. Run during a maintenance window or normal traffic (locks are brief ALTER TABLE ADD COLUMN).
--
-- HOW TO EXECUTE:
--   Option A (via project script with configured environment):
--     pnpm db:migrate
--   Option B (via Neon / Postgres SQL Console directly):
--     Paste and execute the entire SQL block below.
-- ==============================================================================

BEGIN;

-- 1. Add Stripe tracking, reconciliation and inventory reservation columns to "Order" table
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "stripeSessionId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "stripePaymentIntentId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "paymentStatus" TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "reservationStatus" TEXT NOT NULL DEFAULT 'none';
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "refundedAmount" INTEGER NOT NULL DEFAULT 0;

-- 2. Create unique indexes for Stripe Checkout Session and Payment Intent IDs
CREATE UNIQUE INDEX IF NOT EXISTS "Order_stripeSessionId_key" ON "Order"("stripeSessionId");
CREATE UNIQUE INDEX IF NOT EXISTS "Order_stripePaymentIntentId_key" ON "Order"("stripePaymentIntentId");

-- 3. Create StripeEvent table for idempotent webhook event deduplication
CREATE TABLE IF NOT EXISTS "StripeEvent" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id")
);

-- 4. Ensure QuizSubmission table exists for White-Glove Quiz leads & notifications
CREATE TABLE IF NOT EXISTS "QuizSubmission" (
  "id" TEXT NOT NULL,
  "answers" TEXT NOT NULL,
  "preferredContact" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuizSubmission_pkey" PRIMARY KEY ("id")
);

-- 5. Create ProductVariant table for per-size/length pricing, weight, SKU, and inventory
CREATE TABLE IF NOT EXISTS "ProductVariant" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "size" TEXT NOT NULL,
  "variantType" TEXT NOT NULL DEFAULT 'length',
  "price" DOUBLE PRECISION NOT NULL,
  "comparePrice" DOUBLE PRECISION,
  "weight" DOUBLE PRECISION,
  "sku" TEXT,
  "inventoryQty" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ProductVariant_productId_idx" ON "ProductVariant"("productId");

-- 6. Create dedicated Category table for dynamic product categories (independent of Collections)
CREATE TABLE IF NOT EXISTS "Category" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "nameEs" TEXT,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "descriptionEs" TEXT,
  "image" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Category_slug_key" ON "Category"("slug");

-- 7. Add reusable editorial Collection fields (strictly additive, preserving all existing data)
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "subtitle" TEXT;
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "subtitleEs" TEXT;
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "tagline" TEXT;
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "taglineEs" TEXT;
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "bannerImage" TEXT;
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "primaryColor" TEXT;
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "isFeatured" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "isLegacyCategory" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "CollectionProduct_productId_idx" ON "CollectionProduct"("productId");

-- 8. Safely migrate existing traditional category records from "Collection" into "Category"
--    Preserves all existing names, descriptions, images, slugs, and never deletes any row from "Collection".
INSERT INTO "Category" (
  "id", "name", "nameEs", "slug", "description", "descriptionEs", "image", "isActive", "isFeatured", "sortOrder", "createdAt", "updatedAt"
)
SELECT
  'cat_' || c."id",
  c."name",
  c."nameEs",
  LOWER(TRIM(c."slug")),
  c."description",
  c."descriptionEs",
  c."image",
  c."isActive",
  true,
  c."sortOrder",
  c."createdAt",
  CURRENT_TIMESTAMP
FROM "Collection" c
WHERE LOWER(TRIM(c."slug")) IN ('rings', 'necklaces', 'earrings', 'bracelets', 'chains')
ON CONFLICT DO NOTHING;

-- Ensure core baseline jewelry categories exist if not already migrated
INSERT INTO "Category" ("id", "name", "nameEs", "slug", "description", "descriptionEs", "isActive", "isFeatured", "sortOrder", "updatedAt")
VALUES
  ('cat_default_chains', 'Chains', 'Cadenas', 'chains', 'Classic and modern gold chains in various styles.', 'Cadenas de oro clásicas y modernas en varios estilos.', true, true, 1, CURRENT_TIMESTAMP),
  ('cat_default_bracelets', 'Bracelets', 'Pulseras', 'bracelets', 'Elegant bracelets and bangles for every wrist.', 'Elegantes pulseras y brazaletes para cada muñeca.', true, true, 2, CURRENT_TIMESTAMP),
  ('cat_default_earrings', 'Earrings', 'Aretes', 'earrings', 'From studs to drops, find your perfect sparkle.', 'De studs a colgantes, encuentra tu brillo perfecto.', true, true, 3, CURRENT_TIMESTAMP),
  ('cat_default_necklaces', 'Necklaces', 'Collares', 'necklaces', 'Statement necklaces and delicate pendants.', 'Collares statement y colgantes delicados.', true, false, 4, CURRENT_TIMESTAMP),
  ('cat_default_rings', 'Rings', 'Anillos', 'rings', 'Beautiful rings crafted thoughtfully to stand out.', 'Hermosos anillos meticulosamente diseñados.', true, false, 5, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

-- Also preserve any custom category slugs currently used by existing non-deleted products
INSERT INTO "Category" ("id", "name", "nameEs", "slug", "isActive", "isFeatured", "sortOrder", "updatedAt")
SELECT
  'cat_prod_' || LOWER(TRIM(p."category")),
  INITCAP(REPLACE(LOWER(TRIM(p."category")), '-', ' ')),
  INITCAP(REPLACE(LOWER(TRIM(p."category")), '-', ' ')),
  LOWER(TRIM(p."category")),
  true,
  false,
  50,
  CURRENT_TIMESTAMP
FROM "Product" p
WHERE p."category" IS NOT NULL
  AND TRIM(p."category") <> ''
  AND p."slug" NOT LIKE 'deleted-%'
GROUP BY LOWER(TRIM(p."category"))
ON CONFLICT DO NOTHING;

-- Mark migrated traditional category rows in "Collection" as legacy categories without deleting them
-- (Leaves any existing RAÍCES record in "Collection" untouched for inspect-first configuration via pnpm db:configure-raices)
UPDATE "Collection"
SET "isLegacyCategory" = true
WHERE LOWER(TRIM("slug")) IN ('rings', 'necklaces', 'earrings', 'bracelets', 'chains', 'diamond-rings', 'best-sellers')
  AND "isLegacyCategory" = false;

COMMIT;

-- ==============================================================================
-- POST-MIGRATION VERIFICATION QUERIES (Optional check):
-- Run the following queries to verify the columns and table were created successfully:
--
-- SELECT column_name, data_type, column_default, is_nullable
-- FROM information_schema.columns
-- WHERE table_name = 'Order' AND column_name IN (
--   'stripeSessionId', 'stripePaymentIntentId', 'paymentStatus', 'reservationStatus', 'refundedAmount'
-- );
--
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public' AND table_name IN ('StripeEvent', 'QuizSubmission', 'ProductVariant')
-- ORDER BY table_name;
--
-- SELECT column_name, data_type, is_nullable, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'ProductVariant'
-- ORDER BY ordinal_position;
-- ==============================================================================
