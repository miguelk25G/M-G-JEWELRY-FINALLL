-- ==============================================================================
-- M&G JEWELRY: POST-MIGRATION STRICT STRUCTURAL & DATA-PRESERVATION VERIFICATION
-- Any schema, domain-integrity, or unintended before/after order discrepancy
-- raises an unhandled EXCEPTION, causing psql with ON_ERROR_STOP=1 to fail.
--
-- Optional psql variables for strict before-vs-after Order comparison:
--   -v pre_order_count=<int>
--   -v pre_order_digest=<32-char md5 of sorted pre-existing order digests>
--   -v pre_order_row_hashes='<json object mapping pre-existing order id -> md5>'
--   -v pre_order_row_hashes_b64='<base64-encoded JSON object (Windows-safe)>'
--   -v pre_snapshot_ts='<ISO-8601 UTC timestamp taken immediately before migration>'
--   -v allow_concurrent_updates='true|false' (default 'false' for isolated rehearsal)
-- ==============================================================================

\if :{?pre_order_count}
\else
  \set pre_order_count ''
\endif
\if :{?pre_order_digest}
\else
  \set pre_order_digest ''
\endif
\if :{?pre_order_row_hashes}
\else
  \set pre_order_row_hashes ''
\endif
\if :{?pre_order_row_hashes_b64}
\else
  \set pre_order_row_hashes_b64 ''
\endif
\if :{?pre_snapshot_ts}
\else
  \set pre_snapshot_ts ''
\endif
\if :{?allow_concurrent_updates}
\else
  \set allow_concurrent_updates 'false'
\endif

SELECT
  set_config('mg.pre_order_count', :'pre_order_count', false),
  set_config('mg.pre_order_digest', :'pre_order_digest', false),
  set_config('mg.pre_order_row_hashes', :'pre_order_row_hashes', false),
  set_config('mg.pre_order_row_hashes_b64', :'pre_order_row_hashes_b64', false),
  set_config('mg.pre_snapshot_ts', :'pre_snapshot_ts', false),
  set_config('mg.allow_concurrent_updates', :'allow_concurrent_updates', false)
\gset _mg_cfg_

\echo '------------------------------------------------------------------------------'
\echo '1. RUNNING STRICT AUTOMATED INTEGRITY, SCHEMA & ORDER-PRESERVATION ASSERTIONS'
\echo '------------------------------------------------------------------------------'

DO $$
DECLARE
  v_prod_count integer;
  v_order_count integer;
  v_table_count integer;
  v_missing_tables text;
  v_col_count integer;
  v_idx_count integer;
  v_tbl_exists boolean;
  v_pk_exists boolean;
  v_fk_exists boolean;
  v_invalid_order_count integer;
  v_pre_count_txt text := NULLIF(btrim(current_setting('mg.pre_order_count', true)), '');
  v_pre_digest text := NULLIF(btrim(current_setting('mg.pre_order_digest', true)), '');
  v_pre_hashes_txt text := NULLIF(btrim(current_setting('mg.pre_order_row_hashes', true)), '');
  v_pre_hashes_b64 text := NULLIF(btrim(current_setting('mg.pre_order_row_hashes_b64', true)), '');
  v_pre_ts_txt text := NULLIF(btrim(current_setting('mg.pre_snapshot_ts', true)), '');
  v_allow_concurrent boolean := lower(COALESCE(current_setting('mg.allow_concurrent_updates', true), 'false')) = 'true';
  v_pre_hashes jsonb;
  v_pre_count integer;
  v_pre_ts timestamptz;
  v_matched_pre_ids integer;
  v_missing_pre_ids integer;
  v_post_digest text;
  v_unexplained_changes integer;
  v_concurrent_updates integer;
  v_new_concurrent_orders integer;
  v_required_tables text[] := ARRAY[
    'Product',
    'ProductVariant',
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
    'StripeEvent'
  ];
BEGIN
  -- 1. Report existing product and order counts
  SELECT COUNT(*) INTO v_prod_count FROM "Product";
  SELECT COUNT(*) INTO v_order_count FROM "Order";
  RAISE NOTICE 'INFO: Verified current records: % products, % orders.', v_prod_count, v_order_count;

  -- 2. Assert all 19 required application tables exist in public schema
  SELECT COUNT(*) INTO v_table_count
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_type = 'BASE TABLE'
    AND table_name = ANY(v_required_tables);

  IF v_table_count <> array_length(v_required_tables, 1) THEN
    SELECT string_agg(req, ', ' ORDER BY req) INTO v_missing_tables
    FROM unnest(v_required_tables) AS req
    WHERE NOT EXISTS (
      SELECT 1
      FROM information_schema.tables t
      WHERE t.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND t.table_name = req
    );
    RAISE EXCEPTION 'CHECK FAILED: Missing required public tables (% found of 19): %', v_table_count, v_missing_tables;
  END IF;

  -- 3. Assert the 5 Stripe columns on "Order" with exact types, nullability and defaults
  SELECT COUNT(*) INTO v_col_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'Order'
    AND (
      (column_name = 'stripeSessionId' AND data_type = 'text' AND is_nullable = 'YES') OR
      (column_name = 'stripePaymentIntentId' AND data_type = 'text' AND is_nullable = 'YES') OR
      (column_name = 'paymentStatus' AND data_type = 'text' AND is_nullable = 'NO' AND column_default LIKE '%pending%') OR
      (column_name = 'reservationStatus' AND data_type = 'text' AND is_nullable = 'NO' AND column_default LIKE '%none%') OR
      (column_name = 'refundedAmount' AND data_type = 'integer' AND is_nullable = 'NO' AND column_default LIKE '%0%')
    );

  IF v_col_count <> 5 THEN
    RAISE EXCEPTION 'CHECK FAILED: Expected 5 valid Stripe columns on Order table, but found % matching exact specification.', v_col_count;
  END IF;

  -- 4. Assert the 2 unique indexes on "Order"
  SELECT COUNT(*) INTO v_idx_count
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename = 'Order'
    AND indexname IN ('Order_stripeSessionId_key', 'Order_stripePaymentIntentId_key')
    AND indexdef ILIKE '%UNIQUE INDEX%';

  IF v_idx_count <> 2 THEN
    RAISE EXCEPTION 'CHECK FAILED: Expected 2 unique indexes on Order, but found %.', v_idx_count;
  END IF;

  -- 5. Assert StripeEvent table exists and has Primary Key
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'StripeEvent'
  ) INTO v_tbl_exists;

  IF NOT v_tbl_exists THEN
    RAISE EXCEPTION 'CHECK FAILED: Table StripeEvent does not exist.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'StripeEvent' AND constraint_type = 'PRIMARY KEY'
  ) INTO v_pk_exists;

  IF NOT v_pk_exists THEN
    RAISE EXCEPTION 'CHECK FAILED: Primary key constraint on StripeEvent table is missing.';
  END IF;

  -- 5b. Assert ProductVariant table, all 13 columns, PK, FK to Product, and productId index exist
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'ProductVariant'
  ) INTO v_tbl_exists;

  IF NOT v_tbl_exists THEN
    RAISE EXCEPTION 'CHECK FAILED: Table ProductVariant does not exist.';
  END IF;

  SELECT COUNT(*) INTO v_col_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'ProductVariant'
    AND column_name IN (
      'id', 'productId', 'size', 'variantType', 'price', 'comparePrice', 'weight', 'sku',
      'inventoryQty', 'isActive', 'sortOrder', 'createdAt', 'updatedAt'
    );

  IF v_col_count <> 13 THEN
    RAISE EXCEPTION 'CHECK FAILED: Expected 13 columns on ProductVariant table, but found %.', v_col_count;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'ProductVariant' AND constraint_type = 'PRIMARY KEY'
  ) INTO v_pk_exists;

  IF NOT v_pk_exists THEN
    RAISE EXCEPTION 'CHECK FAILED: Primary key constraint on ProductVariant table is missing.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = rel.relnamespace
    JOIN pg_class ref ON ref.oid = c.confrelid
    WHERE n.nspname = 'public'
      AND rel.relname = 'ProductVariant'
      AND c.contype = 'f'
      AND ref.relname = 'Product'
  ) INTO v_fk_exists;

  IF NOT v_fk_exists THEN
    RAISE EXCEPTION 'CHECK FAILED: Foreign key from ProductVariant to Product is missing.';
  END IF;

  SELECT COUNT(*) INTO v_idx_count
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename = 'ProductVariant'
    AND indexname = 'ProductVariant_productId_idx';

  IF v_idx_count <> 1 THEN
    RAISE EXCEPTION 'CHECK FAILED: Index ProductVariant_productId_idx is missing.';
  END IF;

  -- 5c. Assert QuizSubmission table exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'QuizSubmission'
  ) INTO v_tbl_exists;

  IF NOT v_tbl_exists THEN
    RAISE EXCEPTION 'CHECK FAILED: Table QuizSubmission does not exist.';
  END IF;

  -- 6. Strict Order domain & Stripe integrity checks (validates BOTH legacy non-Stripe
  --    orders AND legitimate pre-existing Stripe orders without weakening constraints)
  SELECT COUNT(*) INTO v_invalid_order_count
  FROM "Order"
  WHERE "paymentStatus" IS NULL
     OR "paymentStatus" NOT IN ('pending', 'paid', 'failed', 'refunded', 'partially_refunded')
     OR "reservationStatus" IS NULL
     OR "reservationStatus" NOT IN ('none', 'reserved', 'consumed', 'released', 'restocked')
     OR "refundedAmount" IS NULL
     OR "refundedAmount" < 0
     OR ("stripeSessionId" IS NOT NULL AND btrim("stripeSessionId") = '')
     OR ("stripePaymentIntentId" IS NOT NULL AND btrim("stripePaymentIntentId") = '')
     OR ("paymentStatus" = 'pending' AND "stripeSessionId" IS NULL AND "stripePaymentIntentId" IS NULL AND "refundedAmount" <> 0)
     OR ("paymentStatus" IN ('refunded', 'partially_refunded') AND "refundedAmount" <= 0);

  IF v_invalid_order_count > 0 THEN
    RAISE EXCEPTION 'CHECK FAILED: % Order row(s) violate strict payment/reservation/refund domain integrity constraints.', v_invalid_order_count;
  END IF;

  -- 7. Strict Before-vs-After Order Value Preservation Verification
  --    Compares each pre-existing Order row's exact financial & Stripe state before and
  --    after migration (instead of requiring all orders to carry default Stripe values).
  IF v_pre_hashes_txt IS NULL AND v_pre_hashes_b64 IS NOT NULL THEN
    v_pre_hashes_txt := convert_from(decode(v_pre_hashes_b64, 'base64'), 'UTF8');
  END IF;

  IF v_pre_hashes_txt IS NOT NULL THEN
    v_pre_hashes := v_pre_hashes_txt::jsonb;
    SELECT COUNT(*) INTO v_pre_count FROM jsonb_each_text(v_pre_hashes);

    IF v_pre_count_txt IS NOT NULL AND v_pre_count <> v_pre_count_txt::integer THEN
      RAISE EXCEPTION 'CHECK FAILED: pre_order_count (%) does not match pre_order_row_hashes entry count (%).', v_pre_count_txt, v_pre_count;
    END IF;

    IF v_pre_ts_txt IS NOT NULL THEN
      v_pre_ts := v_pre_ts_txt::timestamptz;
    END IF;

    WITH expected AS (
      SELECT key AS order_id, value AS expected_hash
      FROM jsonb_each_text(v_pre_hashes)
    ),
    actual AS (
      SELECT
        o.id AS order_id,
        o."updatedAt",
        md5(concat_ws('|',
          o.id,
          o."orderNumber",
          o.status,
          o.subtotal::text,
          o.discount::text,
          o.tax::text,
          o.shipping::text,
          o.total::text,
          o.currency,
          o."paymentStatus",
          o."reservationStatus",
          o."refundedAmount"::text,
          COALESCE(o."stripeSessionId", '<NULL>'),
          COALESCE(o."stripePaymentIntentId", '<NULL>'),
          to_char(o."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')
        )) AS actual_hash
      FROM "Order" o
      JOIN expected e ON e.order_id = o.id
    )
    SELECT
      COUNT(a.order_id),
      COUNT(*) FILTER (WHERE a.order_id IS NULL),
      COUNT(*) FILTER (
        WHERE a.order_id IS NOT NULL
          AND a.actual_hash <> e.expected_hash
          AND NOT (v_allow_concurrent AND v_pre_ts IS NOT NULL AND (a."updatedAt" AT TIME ZONE 'UTC') > v_pre_ts)
      ),
      COUNT(*) FILTER (
        WHERE a.order_id IS NOT NULL
          AND a.actual_hash <> e.expected_hash
          AND (v_allow_concurrent AND v_pre_ts IS NOT NULL AND (a."updatedAt" AT TIME ZONE 'UTC') > v_pre_ts)
      ),
      md5(COALESCE(string_agg(a.order_id || ':' || a.actual_hash, E'\n' ORDER BY a.order_id), ''))
    INTO
      v_matched_pre_ids,
      v_missing_pre_ids,
      v_unexplained_changes,
      v_concurrent_updates,
      v_post_digest
    FROM expected e
    LEFT JOIN actual a ON a.order_id = e.order_id;

    IF v_missing_pre_ids > 0 THEN
      RAISE EXCEPTION 'CHECK FAILED: % pre-existing Order row(s) missing after migration (expected %, found %).', v_missing_pre_ids, v_pre_count, v_matched_pre_ids;
    END IF;

    IF v_unexplained_changes > 0 THEN
      RAISE EXCEPTION 'CHECK FAILED: % pre-existing Order row(s) changed value during migration without legitimate concurrent activity.', v_unexplained_changes;
    END IF;

    IF v_pre_digest IS NOT NULL AND v_concurrent_updates = 0 AND v_post_digest <> v_pre_digest THEN
      RAISE EXCEPTION 'CHECK FAILED: Aggregate Order preservation digest mismatch (expected %, got %).', v_pre_digest, v_post_digest;
    END IF;

    SELECT COUNT(*) INTO v_new_concurrent_orders
    FROM "Order" o
    WHERE NOT (v_pre_hashes ? o.id);

    RAISE NOTICE 'SUCCESS: Before/after Order value comparison passed (% pre-existing orders preserved, % concurrent live updates, % new concurrent orders).',
      v_matched_pre_ids, v_concurrent_updates, v_new_concurrent_orders;
  ELSE
    RAISE NOTICE 'INFO: Standalone mode (no pre_order_row_hashes baseline supplied); schema and strict Order domain integrity verified across % orders.', v_order_count;
  END IF;

  RAISE NOTICE 'SUCCESS: All schema, ProductVariant, Stripe, and Order integrity assertions passed.';
END $$;

\echo '------------------------------------------------------------------------------'
\echo '2. DETAILED STRUCTURAL & PII-FREE ORDER SUMMARY OUTPUT'
\echo '------------------------------------------------------------------------------'

\echo '-> Columns in Order (Stripe & reservation fields):'
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'Order'
  AND column_name IN (
    'stripeSessionId', 'stripePaymentIntentId', 'paymentStatus', 'reservationStatus', 'refundedAmount'
  )
ORDER BY column_name;

\echo '-> Unique Indexes on Order:'
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'Order'
  AND indexname IN ('Order_stripeSessionId_key', 'Order_stripePaymentIntentId_key')
ORDER BY indexname;

\echo '-> Table ProductVariant Definition (13 columns):'
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'ProductVariant'
ORDER BY ordinal_position;

\echo '-> Table StripeEvent Definition:'
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'StripeEvent'
ORDER BY ordinal_position;

\echo '-> Data Preservation Summary (Products, Orders, ProductVariants):'
SELECT
  (SELECT COUNT(*)::int FROM "Product")        AS products_count,
  (SELECT COUNT(*)::int FROM "Order")          AS orders_count,
  (SELECT COUNT(*)::int FROM "ProductVariant") AS product_variants_count;

\echo '-> PII-Free Order Status Distribution:'
SELECT
  "paymentStatus",
  "reservationStatus",
  COUNT(*)::int AS order_count,
  COUNT("stripeSessionId")::int AS with_stripe_session,
  COUNT("stripePaymentIntentId")::int AS with_payment_intent,
  COALESCE(SUM("refundedAmount"), 0)::bigint AS total_refunded_amount
FROM "Order"
GROUP BY "paymentStatus", "reservationStatus"
ORDER BY "paymentStatus", "reservationStatus";
