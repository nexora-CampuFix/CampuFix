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

  // 2. Maintenance Categories (8 approved categories)
  const categories = [
    {
      name: "Electrical & Lighting",
      description:
        "Lighting, electrical outlets, wiring, power supply, and electrical fixtures."
    },
    {
      name: "Plumbing & Water",
      description:
        "Water leaks, faucets, sinks, toilets, drainage, and water supply issues."
    },
    {
      name: "Heating & Cooling",
      description:
        "Heating, ventilation, air conditioning units, and climate control."
    },
    {
      name: "Classroom IT & AV",
      description:
        "Projectors, classroom computers, audio-visual equipment, and network drops."
    },
    {
      name: "Furniture & Fixtures",
      description:
        "Desks, chairs, whiteboards, door locks, hinges, and room furnishings."
    },
    {
      name: "Building & Facilities",
      description:
        "Doors, windows, ceilings, walls, flooring, elevators, and structural upkeep."
    },
    {
      name: "Cleaning & Sanitation",
      description:
        "Janitorial needs, spills, waste disposal, and sanitation issues."
    },
    {
      name: "Other",
      description:
        "Other campus maintenance issues not covered by the standard categories."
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
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
