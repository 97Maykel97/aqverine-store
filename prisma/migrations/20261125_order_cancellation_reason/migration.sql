ALTER TABLE "orders"
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6),
  ADD COLUMN "cancelled_by" VARCHAR(20),
  ADD COLUMN "cancel_reason" VARCHAR(500);

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_cancelled_by_check"
  CHECK ("cancelled_by" IS NULL OR "cancelled_by" IN ('customer', 'admin'));

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_cancellation_fields_check"
  CHECK (("cancelled_at" IS NULL AND "cancelled_by" IS NULL AND "cancel_reason" IS NULL)
    OR ("cancelled_at" IS NOT NULL AND "cancelled_by" IS NOT NULL));
