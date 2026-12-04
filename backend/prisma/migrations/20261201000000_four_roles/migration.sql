-- Split STUDENT_STAFF into distinct STUDENT and STAFF roles
CREATE TYPE "UserRole_new" AS ENUM ('STUDENT', 'STAFF', 'ADMIN', 'TECHNICIAN');

ALTER TABLE "user_profiles" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "invitations" ALTER COLUMN "role" DROP DEFAULT;

ALTER TABLE "user_profiles"
  ALTER COLUMN "role" TYPE "UserRole_new"
  USING (
    CASE "role"::text
      WHEN 'STUDENT_STAFF' THEN 'STUDENT'::"UserRole_new"
      ELSE "role"::text::"UserRole_new"
    END
  );

ALTER TABLE "invitations"
  ALTER COLUMN "role" TYPE "UserRole_new"
  USING (
    CASE "role"::text
      WHEN 'STUDENT_STAFF' THEN 'STUDENT'::"UserRole_new"
      ELSE "role"::text::"UserRole_new"
    END
  );

DROP TYPE "UserRole";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";

ALTER TABLE "user_profiles" ALTER COLUMN "role" SET DEFAULT 'STUDENT';
ALTER TABLE "invitations" ALTER COLUMN "role" SET DEFAULT 'TECHNICIAN';
