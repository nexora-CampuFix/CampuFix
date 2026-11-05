-- Additive operational gate. Requires migration provenance and verified isolated restore before deployment.
-- The singleton record is intentionally never automatically deleted or reset.
CREATE TABLE "admin_bootstrap_state" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "state" TEXT NOT NULL,
  "auth_user_id" TEXT,
  "profile_id" TEXT,
  "claimed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMP(3),
  CONSTRAINT "admin_bootstrap_state_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_bootstrap_state_singleton" CHECK ("id" = 1),
  CONSTRAINT "admin_bootstrap_state_valid_state" CHECK ("state" IN ('CLAIMED', 'COMPLETED'))
);
