// Read-only PostgreSQL schema verification gate for M&G Jewelry.
// Confirms all required Prisma tables, columns, and indexes exist in schema `public`
// before incompatible application code is allowed to build/deploy to Production.
// Never mutates data, never resets the database, and never prints credentials.

const { PrismaClient } = require('@prisma/client');

const REQUIRED_TABLES = [
  'Product',
  'ProductVariant',
  'Category',
  'Collection',
  'CollectionProduct',
  'MediaAsset',
  'Order',
  'OrderItem',
  'Transaction',
  'ContactSubmission',
  'User',
  'Account',
  'Session',
  'VerificationToken',
  'SiteSettings',
  'NewsletterSubscriber',
  'QuizSubmission',
  'VipWaitlist',
  'DiscountCode',
  'StripeEvent',
];

const REQUIRED_COLUMNS = {
  Category: [
    'id',
    'name',
    'nameEs',
    'slug',
    'description',
    'descriptionEs',
    'image',
    'isActive',
    'isFeatured',
    'sortOrder',
  ],
  Collection: [
    'subtitle',
    'subtitleEs',
    'tagline',
    'taglineEs',
    'bannerImage',
    'primaryColor',
    'isFeatured',
    'isLegacyCategory',
  ],
  ProductVariant: [
    'id',
    'productId',
    'size',
    'variantType',
    'price',
    'comparePrice',
    'weight',
    'sku',
    'inventoryQty',
    'isActive',
    'sortOrder',
    'createdAt',
    'updatedAt',
  ],
  Order: [
    'stripeSessionId',
    'stripePaymentIntentId',
    'paymentStatus',
    'reservationStatus',
    'refundedAmount',
  ],
  Product: ['weight', 'length', 'sizes', 'inventoryQty', 'isActive'],
  OrderItem: ['size', 'options'],
  QuizSubmission: ['id', 'answers', 'preferredContact', 'createdAt'],
  StripeEvent: ['id', 'type', 'processedAt'],
};

const REQUIRED_INDEXES = [
  { table: 'ProductVariant', index: 'ProductVariant_productId_idx' },
  { table: 'Order', index: 'Order_stripeSessionId_key' },
  { table: 'Order', index: 'Order_stripePaymentIntentId_key' },
];

async function verifyDatabaseSchema() {
  const isPreview = process.env.VERCEL_ENV === 'preview';
  const activeUrl = isPreview
    ? process.env.TEST_PRISMA_DATABASE_URL ||
      process.env.TEST_POSTGRES_URL ||
      process.env.TEST_DATABASE_URL
    : process.env.POSTGRES_URL ||
      process.env.PRISMA_DATABASE_URL ||
      process.env.DATABASE_URL;

  const envPresence = {
    VERCEL_ENV: process.env.VERCEL_ENV || 'local',
    PRISMA_DATABASE_URL: Boolean(process.env.PRISMA_DATABASE_URL),
    POSTGRES_URL: Boolean(process.env.POSTGRES_URL),
    DATABASE_URL: Boolean(process.env.DATABASE_URL),
    TEST_PRISMA_DATABASE_URL: Boolean(process.env.TEST_PRISMA_DATABASE_URL),
  };

  console.log('[verify-db-schema] Checking PostgreSQL schema readiness:', envPresence);

  if (!activeUrl) {
    console.error(
      '[verify-db-schema] ERROR: No PostgreSQL connection string is configured for schema verification.'
    );
    process.exit(1);
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: activeUrl } },
    log: ['error'],
  });

  try {
    const tableRows = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
    `;
    const existingTables = new Set(tableRows.map((r) => r.table_name));

    const missingTables = REQUIRED_TABLES.filter((t) => !existingTables.has(t));

    const colRows = await prisma.$queryRaw`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
    `;
    const colsByTable = new Map();
    for (const row of colRows) {
      if (!colsByTable.has(row.table_name)) {
        colsByTable.set(row.table_name, new Set());
      }
      colsByTable.get(row.table_name).add(row.column_name);
    }

    const missingColumns = [];
    for (const [table, cols] of Object.entries(REQUIRED_COLUMNS)) {
      if (!existingTables.has(table)) continue;
      const present = colsByTable.get(table) || new Set();
      for (const col of cols) {
        if (!present.has(col)) {
          missingColumns.push(`${table}.${col}`);
        }
      }
    }

    const idxRows = await prisma.$queryRaw`
      SELECT tablename, indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
    `;
    const existingIndexes = new Set(idxRows.map((r) => `${r.tablename}.${r.indexname}`));
    const missingIndexes = REQUIRED_INDEXES.filter(
      ({ table, index }) => existingTables.has(table) && !existingIndexes.has(`${table}.${index}`)
    ).map(({ table, index }) => `${table}.${index}`);

    if (missingTables.length > 0 || missingColumns.length > 0 || missingIndexes.length > 0) {
      console.error('[verify-db-schema] SCHEMA CHECK FAILED — Production database is missing required schema objects:');
      if (missingTables.length > 0) {
        console.error(`  - Missing tables (${missingTables.length}): ${missingTables.join(', ')}`);
      }
      if (missingColumns.length > 0) {
        console.error(`  - Missing columns (${missingColumns.length}): ${missingColumns.join(', ')}`);
      }
      if (missingIndexes.length > 0) {
        console.error(`  - Missing indexes (${missingIndexes.length}): ${missingIndexes.join(', ')}`);
      }
      console.error(
        '[verify-db-schema] Remediation: Take a database snapshot/backup, then apply prisma/production-migration.sql via "pnpm db:migrate" (or set AUTO_APPLY_PRODUCTION_MIGRATION="true" for strictly additive idempotent migrations) before deploying.'
      );
      process.exit(1);
    }

    console.log(
      `[verify-db-schema] SUCCESS: Verified all ${REQUIRED_TABLES.length} tables, required columns, and ${REQUIRED_INDEXES.length} critical indexes in schema "public".`
    );
  } catch (err) {
    console.error('[verify-db-schema] ERROR: Failed to verify database schema:', err?.message || err);
    process.exit(1);
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

verifyDatabaseSchema();
