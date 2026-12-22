-- No public pool, recycle box or stars: every customer has an owner, and delete is permanent.

-- Recycled customers were deleted by a user; this is the purge they were waiting for.
DELETE FROM customers WHERE status = 'RECYCLED';

-- Pool customers go back to whoever created them. Stop rather than guess an owner.
UPDATE customers SET owner_id = created_by WHERE owner_id IS NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM customers WHERE owner_id IS NULL) THEN
    RAISE EXCEPTION 'Customers without an owner or creator: assign an owner, then run this migration again';
  END IF;
END $$;

DROP INDEX customers_recycled_idx;
DROP INDEX customers_status_name_key_id_idx;
DROP INDEX "customers_status_code_number_idx";
DROP INDEX "customers_status_last_activity_at_id_idx";
ALTER TABLE customers DROP CONSTRAINT customers_status_owner;
ALTER TABLE customers DROP COLUMN status, DROP COLUMN status_changed_at;
ALTER TABLE customers ALTER COLUMN owner_id SET NOT NULL;
DROP TYPE "CustomerStatus";

-- The sort indexes without the status column ("newest" uses the unique code_number index).
CREATE INDEX customers_name_key_id_idx ON customers (name_key, id);
CREATE INDEX "customers_last_activity_at_id_idx" ON "customers"("last_activity_at" DESC, "id" DESC);

DROP TABLE customer_stars;
ALTER TABLE company_settings DROP COLUMN recycle_retention_days;

-- Timeline kinds of the removed states. Their rows describe states that no longer exist.
DELETE FROM customer_events WHERE kind IN ('RELEASED', 'CLAIMED', 'RECYCLED', 'RESTORED');
ALTER TYPE "CustomerEventKind" RENAME TO "CustomerEventKind_old";
CREATE TYPE "CustomerEventKind" AS ENUM ('CREATED', 'UPDATED', 'OWNER_CHANGED', 'IMPORTED', 'NOTE', 'CALL', 'MEETING', 'VISIT');
ALTER TABLE customer_events ALTER COLUMN kind TYPE "CustomerEventKind" USING kind::text::"CustomerEventKind";
DROP TYPE "CustomerEventKind_old";

-- "Transfer and public pool" is now just transfer.
UPDATE roles SET permissions = array_replace(permissions, 'customer.transfer_pool', 'customer.transfer')
 WHERE 'customer.transfer_pool' = ANY (permissions);
