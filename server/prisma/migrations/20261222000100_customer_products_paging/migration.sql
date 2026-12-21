-- AlterTable
ALTER TABLE "customer_products" ALTER COLUMN "created_at" SET DEFAULT date_trunc('milliseconds', now());

-- CreateIndex
CREATE INDEX "customer_products_customer_id_created_at_product_id_idx" ON "customer_products"("customer_id", "created_at", "product_id");


-- Rows made before this used microseconds: truncate them so their cursors round-trip through JS dates.
UPDATE "customer_products" SET "created_at" = date_trunc('milliseconds', "created_at")
 WHERE "created_at" <> date_trunc('milliseconds', "created_at");
