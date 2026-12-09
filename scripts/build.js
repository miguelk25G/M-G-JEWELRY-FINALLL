// Production-safe build runner for M&G Jewelry
// Separates dangerous schema push operations from the production build pipeline.
const { spawnSync } = require('child_process');
const path = require('path');

// Ensure node binary directory is in PATH for Turbopack loader subprocesses
const nodeBinDir = path.dirname(process.execPath);
if (!process.env.PATH?.includes(nodeBinDir)) {
  process.env.PATH = `${nodeBinDir}${path.delimiter}${process.env.PATH || ''}`;
}

const isPreview = process.env.VERCEL_ENV === 'preview';
const isProduction = process.env.VERCEL_ENV === 'production';

function run(cmd, args) {
  console.log(`[build] Running: ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    env: process.env,
    shell: false,
  });
  if (res.status !== 0) {
    console.error(`[build] Command failed with exit code ${res.status}: ${cmd} ${args.join(' ')}`);
    process.exit(res.status ?? 1);
  }
}

console.log(`[build] Build process started. Environment: VERCEL_ENV=${process.env.VERCEL_ENV || 'local'}`);

// 1. Always generate Prisma client
const withEnv = path.join(__dirname, 'with-env.js');
run(process.execPath, [withEnv, 'prisma', 'generate']);

// 2. In Preview: validate connection to mg-database-test BEFORE any schema push or write tests
if (isPreview) {
  console.log('[build] Vercel Preview detected: validating mg-database-test connection before schema push or write tests.');
  run(process.execPath, [path.join(__dirname, 'validate-test-db.js')]);
  run(process.execPath, [withEnv, 'prisma', 'db', 'push']);
  run(process.execPath, ['--import', 'tsx', '--test', path.join(__dirname, 'test-payments.ts'), path.join(__dirname, 'test-payments-postgres.ts'), path.join(__dirname, 'test-white-glove.ts'), path.join(__dirname, 'test-best-sellers.ts'), path.join(__dirname, 'test-categories-collections.ts'), path.join(__dirname, 'test-analytics.ts'), path.join(__dirname, 'test-checkout-transactions.ts')]);
  run(process.execPath, ['--import', 'tsx', path.join(__dirname, 'test-checkout-flows.js')]);
} else if (isProduction) {
  // 3. In Production: strictly skip prisma db push to protect production database integrity.
  // Optionally apply strictly additive, idempotent SQL migrations when explicitly enabled,
  // and ALWAYS verify required tables/columns exist before compiling & promoting production traffic.
  console.log('[build] Vercel Production detected: prisma db push is intentionally SKIPPED to protect production database.');
  if (process.env.AUTO_APPLY_PRODUCTION_MIGRATION === 'true') {
    console.log('[build] AUTO_APPLY_PRODUCTION_MIGRATION=true: applying strictly additive, idempotent prisma/production-migration.sql...');
    run(process.execPath, [withEnv, 'prisma', 'db', 'execute', '--file', path.join(__dirname, '..', 'prisma', 'production-migration.sql'), '--schema', path.join(__dirname, '..', 'prisma', 'schema.prisma')]);
  } else {
    console.log('[build] Apply schema changes safely via "pnpm db:migrate" using prisma/production-migration.sql after taking a database backup (or set AUTO_APPLY_PRODUCTION_MIGRATION=true).');
  }
  if (process.env.SKIP_PRODUCTION_SCHEMA_CHECK !== 'true') {
    console.log('[build] Verifying required PostgreSQL tables, columns, and indexes before Next.js production build...');
    run(process.execPath, [withEnv, 'node', path.join(__dirname, 'verify-db-schema.js')]);
  }
} else {
  console.log('[build] Local/development build detected: prisma db push is not auto-executed during build.');
}

// 4. Next.js build
run(process.execPath, [withEnv, 'next', 'build']);

console.log('[build] Build completed successfully.');
