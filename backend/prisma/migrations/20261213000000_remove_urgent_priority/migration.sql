-- Remove URGENT from RequestPriority enum and map any existing URGENT rows to HIGH
CREATE TYPE "RequestPriority_new" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

ALTER TABLE "maintenance_requests" ALTER COLUMN "priority" DROP DEFAULT;

ALTER TABLE "maintenance_requests"
  ALTER COLUMN "priority" TYPE "RequestPriority_new"
  USING (
    CASE "priority"::text
      WHEN 'URGENT' THEN 'HIGH'::"RequestPriority_new"
      ELSE "priority"::text::"RequestPriority_new"
    END
  );

DROP TYPE "RequestPriority";
ALTER TYPE "RequestPriority_new" RENAME TO "RequestPriority";

ALTER TABLE "maintenance_requests" ALTER COLUMN "priority" SET DEFAULT 'MEDIUM';
