-- Hand-written, ahead of the generated part: customers.code_number defaults to the sequence,
-- and pg_trgm backs the search index (Supabase keeps extensions in their own schema).
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE SEQUENCE customer_code_seq AS bigint;

-- CreateEnum
CREATE TYPE "CustomerStatus" AS ENUM ('ACTIVE', 'POOL', 'RECYCLED');

-- CreateEnum
CREATE TYPE "CustomerEventKind" AS ENUM ('CREATED', 'UPDATED', 'OWNER_CHANGED', 'RELEASED', 'CLAIMED', 'RECYCLED', 'RESTORED', 'IMPORTED', 'NOTE', 'CALL', 'MEETING', 'VISIT');

-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "recycle_retention_days" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "number_series" (
    "id" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT 'CUST-',
    "suffix" TEXT NOT NULL DEFAULT '',
    "min_digits" INTEGER NOT NULL DEFAULT 4,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "number_series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "code_number" BIGINT NOT NULL DEFAULT nextval('customer_code_seq'::regclass),
    "code" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "type_id" UUID,
    "source_id" UUID,
    "grade_id" UUID,
    "business_type_id" UUID,
    "country_code" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "fax" TEXT,
    "website" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postal_code" TEXT,
    "bank_name" TEXT,
    "bank_account" TEXT,
    "notes" TEXT,
    "owner_id" UUID,
    "status" "CustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "status_changed_at" TIMESTAMPTZ,
    "created_by" UUID,
    "last_activity_at" TIMESTAMPTZ NOT NULL DEFAULT date_trunc('milliseconds', now()),
    "contacts_text" TEXT,
    "name_key" TEXT,
    "search_text" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_contacts" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "mobile" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_stars" (
    "user_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_stars_pkey" PRIMARY KEY ("user_id","customer_id")
);

-- CreateTable
CREATE TABLE "customer_events" (
    "id" BIGSERIAL NOT NULL,
    "customer_id" UUID NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_id" UUID,
    "kind" "CustomerEventKind" NOT NULL,
    "body" TEXT,
    "meta" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_code_number_key" ON "customers"("code_number");

-- CreateIndex
CREATE UNIQUE INDEX "customers_code_key" ON "customers"("code");

-- CreateIndex
CREATE INDEX "customers_status_code_number_idx" ON "customers"("status", "code_number");

-- CreateIndex
CREATE INDEX "customers_status_last_activity_at_id_idx" ON "customers"("status", "last_activity_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "customers_owner_id_idx" ON "customers"("owner_id");

-- CreateIndex
CREATE INDEX "customers_type_id_idx" ON "customers"("type_id");

-- CreateIndex
CREATE INDEX "customers_source_id_idx" ON "customers"("source_id");

-- CreateIndex
CREATE INDEX "customers_grade_id_idx" ON "customers"("grade_id");

-- CreateIndex
CREATE INDEX "customers_business_type_id_idx" ON "customers"("business_type_id");

-- CreateIndex
CREATE INDEX "customers_country_code_idx" ON "customers"("country_code");

-- CreateIndex
CREATE INDEX "customer_contacts_customer_id_idx" ON "customer_contacts"("customer_id");

-- CreateIndex
CREATE INDEX "customer_stars_customer_id_idx" ON "customer_stars"("customer_id");

-- CreateIndex
CREATE INDEX "customer_events_customer_id_id_idx" ON "customer_events"("customer_id", "id" DESC);

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_business_type_id_fkey" FOREIGN KEY ("business_type_id") REFERENCES "lookup_values"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_stars" ADD CONSTRAINT "customer_stars_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_stars" ADD CONSTRAINT "customer_stars_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_events" ADD CONSTRAINT "customer_events_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_events" ADD CONSTRAINT "customer_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ===========================================================================
-- Hand-written (Phase 3 spec §2)
-- ===========================================================================

ALTER SEQUENCE customer_code_seq OWNED BY customers.code_number;
INSERT INTO number_series (id) VALUES ('customer');

-- prefix + number + suffix. The number is padded to min_digits but never cut:
-- lpad('10000', 4, '0') would give '1000'.
CREATE FUNCTION set_customer_code() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s number_series;
  n text := NEW.code_number::text;
BEGIN
  SELECT * INTO STRICT s FROM number_series WHERE id = 'customer';
  NEW.code := s.prefix
           || CASE WHEN length(n) >= s.min_digits THEN n ELSE lpad(n, s.min_digits, '0') END
           || s.suffix;
  RETURN NEW;
END $$;
CREATE TRIGGER set_code BEFORE INSERT ON customers FOR EACH ROW EXECUTE FUNCTION set_customer_code();

-- Generated columns. Prisma can't declare them, so its plain columns are swapped for them.
-- The API never writes them. They are computed after BEFORE triggers, so they see the code.
ALTER TABLE customers DROP COLUMN name_key, DROP COLUMN search_text;
ALTER TABLE customers
  ADD COLUMN name_key text GENERATED ALWAYS AS (lower(name)) STORED,
  ADD COLUMN search_text text GENERATED ALWAYS AS (lower(
    code || ' ' || name || ' ' || coalesce(email, '') || ' ' || coalesce(phone, '') || ' ' ||
    regexp_replace(coalesce(phone, ''), '\D', '', 'g') || ' ' || coalesce(website, '') || ' ' ||
    coalesce(city, '') || ' ' || coalesce(contacts_text, ''))) STORED;

-- A recycled customer keeps its owner, so restore can give it back.
ALTER TABLE customers ADD CONSTRAINT customers_status_owner CHECK (
  (status = 'ACTIVE' AND owner_id IS NOT NULL) OR (status = 'POOL' AND owner_id IS NULL) OR status = 'RECYCLED');

CREATE INDEX customers_status_name_key_id_idx ON customers (status, name_key, id);
CREATE INDEX customers_search_text_trgm_idx ON customers USING gin (search_text extensions.gin_trgm_ops);
CREATE INDEX customers_recycled_idx ON customers (status_changed_at) WHERE status = 'RECYCLED';
CREATE UNIQUE INDEX customer_contacts_one_primary ON customer_contacts (customer_id) WHERE is_primary;

-- customers.contacts_text, which search_text includes. Statement-level: an import batch of
-- 1,000 contacts updates its customers in one statement, not 1,000.
CREATE FUNCTION customer_contacts_sync() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ids uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT customer_id) INTO ids FROM new_rows;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT customer_id) INTO ids FROM old_rows;
  ELSE
    SELECT array_agg(DISTINCT customer_id) INTO ids
      FROM (SELECT customer_id FROM new_rows UNION SELECT customer_id FROM old_rows) r;
  END IF;
  UPDATE customers c SET contacts_text = t.txt
    FROM (SELECT x.id,
                 (SELECT lower(string_agg(concat_ws(' ', cc.name, cc.email, cc.phone,
                                                    regexp_replace(cc.phone, '\D', '', 'g'), cc.mobile),
                                          ' ' ORDER BY cc.created_at))
                    FROM customer_contacts cc WHERE cc.customer_id = x.id) AS txt
            FROM unnest(ids) AS x(id)) t
   WHERE c.id = t.id AND c.contacts_text IS DISTINCT FROM t.txt;
  RETURN NULL;
END $$;
CREATE TRIGGER contacts_sync_insert AFTER INSERT ON customer_contacts
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION customer_contacts_sync();
CREATE TRIGGER contacts_sync_update AFTER UPDATE ON customer_contacts
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION customer_contacts_sync();
CREATE TRIGGER contacts_sync_delete AFTER DELETE ON customer_contacts
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION customer_contacts_sync();

-- audit_row(): derived columns stay out of the event log, and last_activity_at is noise like
-- updated_at, so a contacts sync or a note bumping the activity time logs nothing.
CREATE OR REPLACE FUNCTION audit_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  hidden  text[] := ARRAY['password_hash', 'secret', 'pending_secret'];
  noise   text[] := ARRAY['updated_at', 'last_login_at', 'last_activity_at'];
  derived text[] := ARRAY['search_text', 'name_key', 'contacts_text'];
  actor   text   := nullif(current_setting('app.actor_id', true), '');
  o       jsonb;
  n       jsonb;
  v_before jsonb;
  v_after  jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD) - derived; END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW) - derived; END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Changed columns only; secrets show as "[redacted]" so a change is still visible.
    SELECT jsonb_object_agg(k, CASE WHEN k = ANY(hidden) THEN '"[redacted]"'::jsonb ELSE o -> k END),
           jsonb_object_agg(k, CASE WHEN k = ANY(hidden) THEN '"[redacted]"'::jsonb ELSE n -> k END)
      INTO v_before, v_after
      FROM jsonb_object_keys(n) AS k
     WHERE (n -> k) IS DISTINCT FROM (o -> k)
       AND NOT k = ANY(noise);
    IF v_after IS NULL THEN RETURN NULL; END IF; -- nothing meaningful changed
  ELSE
    v_before := o - hidden;
    v_after  := n - hidden;
  END IF;

  INSERT INTO audit_log (actor_type, actor_id, action, entity, entity_id, before, after, ip, user_agent, request_id)
  VALUES (
    (CASE WHEN actor IS NULL THEN 'SYSTEM' ELSE 'USER' END)::"ActorType",
    actor::uuid,
    TG_OP,
    TG_TABLE_NAME,
    coalesce(n ->> 'id', o ->> 'id', n ->> 'user_id', o ->> 'user_id'),
    v_before,
    v_after,
    nullif(current_setting('app.ip', true), '')::inet,
    nullif(current_setting('app.user_agent', true), ''),
    nullif(current_setting('app.request_id', true), '')
  );
  RETURN NULL;
END $$;

CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON number_series     FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON customers         FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON customer_contacts FOR EACH ROW EXECUTE FUNCTION audit_row();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['number_series','customers','customer_contacts','customer_stars','customer_events'] LOOP
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
  END LOOP;
END $$;

-- The old CRM's "Lead" status becomes a Type value, listed first. Only on an already-seeded
-- database: on an empty one the seed adds it, and a row here would make the seed skip the list.
INSERT INTO lookup_values (id, list, name, sort_order)
SELECT gen_random_uuid(), 'TYPE', 'Lead', -1
 WHERE EXISTS (SELECT 1 FROM lookup_values WHERE list = 'TYPE')
ON CONFLICT DO NOTHING;
