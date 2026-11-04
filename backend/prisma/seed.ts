import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Starting CampuFix database seed...");

  // 1. Initial Campuses (P06: Engineering Faculty Campus and Main Campus only; do not invent blocks/floors/rooms)
  const engineeringCampus = await prisma.campus.upsert({
    where: { code: "ENG" },
    update: { name: "Engineering Faculty Campus", isActive: true },
    create: {
      name: "Engineering Faculty Campus",
      code: "ENG",
      isActive: true
    }
  });

  const mainCampus = await prisma.campus.upsert({
    where: { code: "MAIN" },
    update: { name: "Main Campus", isActive: true },
    create: {
      name: "Main Campus",
      code: "MAIN",
      isActive: true
    }
  });

  console.log(`Campuses seeded: ${engineeringCampus.name}, ${mainCampus.name}`);

  // Remove any unreferenced placeholder blocks invented before P06
  await prisma.block.deleteMany({
    where: {
      campusId: engineeringCampus.id,
      name: "Block A",
      requests: { none: {} }
    }
  });

  // 2. Maintenance Categories
  const categories = [
    {
      name: "Electrical",
      description:
        "Lighting, electrical outlets, wiring, power supply, and electrical fixtures."
    },
    {
      name: "Plumbing",
      description:
        "Water leaks, faucets, sinks, toilets, drainage, and water supply issues."
    },
    {
      name: "HVAC",
      description:
        "Heating, ventilation, air conditioning units, and climate control."
    },
    {
      name: "Furniture & Fixtures",
      description:
        "Desks, chairs, whiteboards, door locks, hinges, and room furnishings."
    },
    {
      name: "General Maintenance",
      description:
        "Painting, flooring, windows, pest control, and structural upkeep."
    }
  ];

  for (const cat of categories) {
    await prisma.maintenanceCategory.upsert({
      where: { name: cat.name },
      update: { description: cat.description, isActive: true },
      create: {
        name: cat.name,
        description: cat.description,
        isActive: true
      }
    });
  }

  console.log(`Seeded ${categories.length} maintenance categories.`);
  console.log("Database seed completed successfully.");
}

main()
  .catch((e) => {
    console.error("Database seed failed:", e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
