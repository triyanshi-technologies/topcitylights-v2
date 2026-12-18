-- CreateEnum
CREATE TYPE "LookupList" AS ENUM ('TYPE', 'SOURCE', 'GRADE', 'BUSINESS_TYPE', 'COUNTRY');

-- CreateEnum
CREATE TYPE "LocationStatus" AS ENUM ('PENDING', 'RESOLVED', 'UNKNOWN');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatar_url" TEXT,
ADD COLUMN     "phone" TEXT;

-- CreateTable
CREATE TABLE "company_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "crm_name" TEXT NOT NULL DEFAULT 'TopCity Light CRM',
    "logo_url" TEXT,
    "legal_name" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postal_code" TEXT,
    "country_code" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lookup_values" (
    "id" UUID NOT NULL,
    "list" "LookupList" NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lookup_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_events" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "success" BOOLEAN NOT NULL,
    "method" TEXT NOT NULL,
    "mfa_pending" BOOLEAN NOT NULL DEFAULT false,
    "failure_reason" TEXT,
    "ip" INET,
    "user_agent" TEXT,
    "browser" TEXT,
    "os" TEXT,
    "device_type" TEXT NOT NULL DEFAULT 'unknown',
    "location_status" "LocationStatus" NOT NULL DEFAULT 'PENDING',
    "country_code" TEXT,
    "region" TEXT,
    "city" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ip_locations" (
    "ip" INET NOT NULL,
    "status" "LocationStatus" NOT NULL,
    "country_code" TEXT,
    "region" TEXT,
    "city" TEXT,
    "fetched_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ip_locations_pkey" PRIMARY KEY ("ip")
);

-- CreateIndex
CREATE INDEX "lookup_values_list_sort_order_idx" ON "lookup_values"("list", "sort_order");

-- CreateIndex
CREATE INDEX "login_events_user_id_id_idx" ON "login_events"("user_id", "id" DESC);

-- CreateIndex
CREATE INDEX "login_events_at_idx" ON "login_events"("at");

-- AddForeignKey
ALTER TABLE "login_events" ADD CONSTRAINT "login_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ===========================================================================
-- Hand-written (Phase 2 spec §2)
-- ===========================================================================

ALTER TABLE company_settings ADD CONSTRAINT company_settings_single_row CHECK (id = 1);
INSERT INTO company_settings (id) VALUES (1);

CREATE UNIQUE INDEX lookup_values_list_name_key ON lookup_values (list, lower(name));
CREATE UNIQUE INDEX lookup_values_list_code_key ON lookup_values (list, code) WHERE code IS NOT NULL;

CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON company_settings FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON lookup_values    FOR EACH ROW EXECUTE FUNCTION audit_row();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['company_settings','lookup_values','login_events','ip_locations'] LOOP
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
  END LOOP;
END $$;
