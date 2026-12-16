-- Remove CLOSED from RequestStatus enum and map any existing CLOSED rows to RESOLVED
CREATE TYPE "RequestStatus_new" AS ENUM (
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'ASSIGNED',
  'IN_PROGRESS',
  'RESOLVED',
  'REJECTED',
  'CANCELLED'
);

ALTER TABLE "maintenance_requests" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "maintenance_requests"
  ALTER COLUMN "status" TYPE "RequestStatus_new"
  USING (
    CASE "status"::text
      WHEN 'CLOSED' THEN 'RESOLVED'::"RequestStatus_new"
      ELSE "status"::text::"RequestStatus_new"
    END
  );

ALTER TABLE "request_status_histories"
  ALTER COLUMN "previous_status" TYPE "RequestStatus_new"
  USING (
    CASE
      WHEN "previous_status" IS NULL THEN NULL
      WHEN "previous_status"::text = 'CLOSED' THEN 'RESOLVED'::"RequestStatus_new"
      ELSE "previous_status"::text::"RequestStatus_new"
    END
  );

ALTER TABLE "request_status_histories"
  ALTER COLUMN "new_status" TYPE "RequestStatus_new"
  USING (
    CASE "new_status"::text
      WHEN 'CLOSED' THEN 'RESOLVED'::"RequestStatus_new"
      ELSE "new_status"::text::"RequestStatus_new"
    END
  );

DROP TYPE "RequestStatus";
ALTER TYPE "RequestStatus_new" RENAME TO "RequestStatus";

ALTER TABLE "maintenance_requests" ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';
