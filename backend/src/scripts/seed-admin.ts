/**
 * Initial administrator seed. Run from a trusted backend environment only:
 *   npm run seed:admin -- --confirm <ADMIN_SEED_SECRET>
 * Requires ADMIN_SEED_SECRET, ADMIN_SEED_EMAIL, ADMIN_SEED_PASSWORD in backend/.env.
 */
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { seedInitialAdmin, AdminSeedError } from "../modules/admin/admin-seed.service.js";

function readConfirmArg(argv: string[]): string | undefined {
  const idx = argv.indexOf("--confirm");
  return idx >= 0 ? argv[idx + 1] : undefined;
}

async function main(): Promise<void> {
  const outcome = await seedInitialAdmin({
    email: env.ADMIN_SEED_EMAIL,
    password: env.ADMIN_SEED_PASSWORD,
    displayName: env.ADMIN_SEED_DISPLAY_NAME,
    configuredSecret: env.ADMIN_SEED_SECRET,
    providedSecret: readConfirmArg(process.argv.slice(2))
  });
  console.log(
    outcome === "CREATED"
      ? "Initial administrator created."
      : outcome === "BOOTSTRAP_DISABLED"
      ? "Initial administrator bootstrap is permanently disabled. Use privileged operational recovery if no active administrator remains."
      : "An administrator already exists. Nothing was changed."
  );
}

main()
  .catch((err) => {
    console.error("Admin seed failed:", err instanceof AdminSeedError ? err.message : "unexpected error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

