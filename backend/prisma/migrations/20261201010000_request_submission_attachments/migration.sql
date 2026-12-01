-- Create sequence for concurrency-safe human-readable request numbers
CREATE SEQUENCE IF NOT EXISTS "maintenance_request_number_seq" START WITH 1 INCREMENT BY 1;

-- Add request_number and idempotency_key columns
ALTER TABLE "maintenance_requests" ADD COLUMN "request_number" TEXT;
ALTER TABLE "maintenance_requests" ADD COLUMN "idempotency_key" TEXT;
ALTER TABLE "maintenance_requests" ALTER COLUMN "priority" SET DEFAULT 'MEDIUM';

-- Backfill existing rows with unique human-readable request numbers
UPDATE "maintenance_requests"
SET "request_number" = 'CF-' || TO_CHAR(COALESCE("created_at", NOW()), 'YYYY') || '-' || LPAD(nextval('maintenance_request_number_seq')::TEXT, 6, '0')
WHERE "request_number" IS NULL;

ALTER TABLE "maintenance_requests" ALTER COLUMN "request_number" SET NOT NULL;
CREATE UNIQUE INDEX "maintenance_requests_request_number_key" ON "maintenance_requests"("request_number");
CREATE UNIQUE INDEX "maintenance_requests_requester_id_idempotency_key_key" ON "maintenance_requests"("requester_id", "idempotency_key");

-- Create request_attachments table
CREATE TABLE "request_attachments" (
  "id" TEXT NOT NULL,
  "request_id" TEXT NOT NULL,
  "uploader_id" TEXT NOT NULL,
  "original_name" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "storage_key" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "request_attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "request_attachments_storage_key_key" ON "request_attachments"("storage_key");
CREATE INDEX "request_attachments_request_id_idx" ON "request_attachments"("request_id");

ALTER TABLE "request_attachments"
  ADD CONSTRAINT "request_attachments_request_id_fkey"
  FOREIGN KEY ("request_id") REFERENCES "maintenance_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
