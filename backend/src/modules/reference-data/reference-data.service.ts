import { Prisma, UserProfile, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../middleware/errorHandler.js";
import { recordAuditLog } from "../audit/audit.service.js";
import {
  BlockDto,
  CampusDto,
  FloorDto,
  MaintenanceCategoryDto,
  RoomDto,
  toBlockDto,
  toCampusDto,
  toFloorDto,
  toMaintenanceCategoryDto,
  toRoomDto,
  ValidatedLocationHierarchyDto
} from "./reference-data.dto.js";
import {
  CreateBlockInput,
  CreateCampusInput,
  CreateCategoryInput,
  CreateFloorInput,
  CreateRoomInput,
  UpdateBlockInput,
  UpdateCampusInput,
  UpdateCategoryInput,
  UpdateFloorInput,
  UpdateRoomInput,
  ValidateLocationHierarchyInput
} from "./reference-data.schema.js";

export const INITIAL_CAMPUSES = [
  {
    name: "Engineering Faculty Campus",
    code: "ENG"
  },
  {
    name: "Main Campus",
    code: "MAIN"
  }
] as const;

export const INITIAL_CATEGORIES = [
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
] as const;

const CAMPUS_SELECT = {
  id: true,
  name: true,
  code: true,
  isActive: true,
  createdAt: true,
  updatedAt: true
} satisfies Prisma.CampusSelect;

const BLOCK_SELECT = {
  id: true,
  campusId: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true
} satisfies Prisma.BlockSelect;

const FLOOR_SELECT = {
  id: true,
  blockId: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true
} satisfies Prisma.FloorSelect;

const ROOM_SELECT = {
  id: true,
  floorId: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true
} satisfies Prisma.RoomSelect;

const CATEGORY_SELECT = {
  id: true,
  name: true,
  description: true,
  isActive: true,
  createdAt: true,
  updatedAt: true
} satisfies Prisma.MaintenanceCategorySelect;

function isUniqueConstraintError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

/**
 * Idempotently ensures the two initial campuses ("Engineering Faculty Campus"
 * and "Main Campus") and default maintenance categories exist.
 * Does NOT invent blocks, floors, rooms, or building names.
 */
export async function ensureInitialReferenceData(): Promise<{
  campuses: CampusDto[];
  categories: MaintenanceCategoryDto[];
}> {
  const campuses: CampusDto[] = [];
  for (const campusDef of INITIAL_CAMPUSES) {
    const row = await prisma.campus.upsert({
      where: { code: campusDef.code },
      update: { name: campusDef.name, isActive: true },
      create: {
        name: campusDef.name,
        code: campusDef.code,
        isActive: true
      },
      select: CAMPUS_SELECT
    });
    campuses.push(toCampusDto(row));
  }

  const categories: MaintenanceCategoryDto[] = [];
  for (const catDef of INITIAL_CATEGORIES) {
    const row = await prisma.maintenanceCategory.upsert({
      where: { name: catDef.name },
      update: { description: catDef.description, isActive: true },
      create: {
        name: catDef.name,
        description: catDef.description,
        isActive: true
      },
      select: CATEGORY_SELECT
    });
    categories.push(toMaintenanceCategoryDto(row));
  }

  return { campuses, categories };
}

// ============================================================================
// Campuses
// ============================================================================

export async function listCampuses(
  actor: UserProfile,
  includeInactive = false
): Promise<CampusDto[]> {
  const showInactive = actor.role === UserRole.ADMIN && includeInactive;
  const rows = await prisma.campus.findMany({
    where: showInactive ? {} : { isActive: true },
    select: CAMPUS_SELECT,
    orderBy: { name: "asc" }
  });
  return rows.map(toCampusDto);
}

export async function getCampusById(
  actor: UserProfile,
  campusId: string
): Promise<CampusDto> {
  const row = await prisma.campus.findUnique({
    where: { id: campusId },
    select: CAMPUS_SELECT
  });

  if (!row || (!row.isActive && actor.role !== UserRole.ADMIN)) {
    throw new AppError("Campus not found", 404, "CAMPUS_NOT_FOUND");
  }

  return toCampusDto(row);
}

export async function createCampus(
  actor: UserProfile,
  input: CreateCampusInput
): Promise<CampusDto> {
  const existing = await prisma.campus.findFirst({
    where: {
      OR: [
        { name: { equals: input.name, mode: "insensitive" } },
        { code: { equals: input.code, mode: "insensitive" } }
      ]
    },
    select: { id: true }
  });

  if (existing) {
    throw new AppError(
      "A campus with this name or code already exists",
      409,
      "CAMPUS_ALREADY_EXISTS"
    );
  }

  try {
    const created = await prisma.campus.create({
      data: {
        name: input.name,
        code: input.code,
        isActive: input.isActive
      },
      select: CAMPUS_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "CAMPUS_CREATED",
      targetType: "Campus",
      targetId: created.id,
      metadata: {
        name: created.name,
        code: created.code,
        isActive: created.isActive
      }
    });

    return toCampusDto(created);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A campus with this name or code already exists",
        409,
        "CAMPUS_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

export async function updateCampus(
  actor: UserProfile,
  campusId: string,
  input: UpdateCampusInput
): Promise<CampusDto> {
  const current = await prisma.campus.findUnique({
    where: { id: campusId },
    select: CAMPUS_SELECT
  });

  if (!current) {
    throw new AppError("Campus not found", 404, "CAMPUS_NOT_FOUND");
  }

  if (input.name !== undefined || input.code !== undefined) {
    const duplicateConditions: Prisma.CampusWhereInput[] = [];
    if (input.name !== undefined) {
      duplicateConditions.push({
        name: { equals: input.name, mode: "insensitive" }
      });
    }
    if (input.code !== undefined) {
      duplicateConditions.push({
        code: { equals: input.code, mode: "insensitive" }
      });
    }

    const conflict = await prisma.campus.findFirst({
      where: {
        id: { not: campusId },
        OR: duplicateConditions
      },
      select: { id: true }
    });

    if (conflict) {
      throw new AppError(
        "A campus with this name or code already exists",
        409,
        "CAMPUS_ALREADY_EXISTS"
      );
    }
  }

  try {
    const updated = await prisma.campus.update({
      where: { id: campusId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {})
      },
      select: CAMPUS_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "CAMPUS_UPDATED",
      targetType: "Campus",
      targetId: updated.id,
      metadata: {
        name: updated.name,
        code: updated.code,
        isActive: updated.isActive
      }
    });

    return toCampusDto(updated);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A campus with this name or code already exists",
        409,
        "CAMPUS_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

// ============================================================================
// Blocks (Campus -> Block)
// ============================================================================

export async function listBlocksByCampus(
  actor: UserProfile,
  campusId: string,
  includeInactive = false
): Promise<BlockDto[]> {
  const campus = await prisma.campus.findUnique({
    where: { id: campusId },
    select: { id: true, isActive: true }
  });

  if (!campus || (!campus.isActive && actor.role !== UserRole.ADMIN)) {
    throw new AppError("Campus not found", 404, "CAMPUS_NOT_FOUND");
  }

  const showInactive = actor.role === UserRole.ADMIN && includeInactive;
  const rows = await prisma.block.findMany({
    where: {
      campusId,
      ...(showInactive ? {} : { isActive: true })
    },
    select: BLOCK_SELECT,
    orderBy: { name: "asc" }
  });

  return rows.map(toBlockDto);
}

export async function createBlock(
  actor: UserProfile,
  campusId: string,
  input: CreateBlockInput
): Promise<BlockDto> {
  if (input.campusId && input.campusId !== campusId) {
    throw new AppError(
      "Campus ID in request body does not match campus ID in URL",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const campus = await prisma.campus.findUnique({
    where: { id: campusId },
    select: { id: true }
  });

  if (!campus) {
    throw new AppError("Campus not found", 404, "CAMPUS_NOT_FOUND");
  }

  const duplicate = await prisma.block.findFirst({
    where: {
      campusId,
      name: { equals: input.name, mode: "insensitive" }
    },
    select: { id: true }
  });

  if (duplicate) {
    throw new AppError(
      "A block with this name already exists in the selected campus",
      409,
      "BLOCK_ALREADY_EXISTS"
    );
  }

  try {
    const created = await prisma.block.create({
      data: {
        campusId,
        name: input.name,
        isActive: input.isActive
      },
      select: BLOCK_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "BLOCK_CREATED",
      targetType: "Block",
      targetId: created.id,
      metadata: {
        campusId: created.campusId,
        name: created.name,
        isActive: created.isActive
      }
    });

    return toBlockDto(created);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A block with this name already exists in the selected campus",
        409,
        "BLOCK_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

export async function updateBlock(
  actor: UserProfile,
  blockId: string,
  input: UpdateBlockInput,
  expectedCampusId?: string
): Promise<BlockDto> {
  const current = await prisma.block.findUnique({
    where: { id: blockId },
    select: BLOCK_SELECT
  });

  if (!current) {
    throw new AppError("Block not found", 404, "BLOCK_NOT_FOUND");
  }

  if (expectedCampusId && current.campusId !== expectedCampusId) {
    throw new AppError(
      "Selected block does not belong to the specified campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.campusId && input.campusId !== current.campusId) {
    throw new AppError(
      "Block cannot be reassigned to a different campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.name === undefined && input.isActive === undefined) {
    throw new AppError(
      "At least one field (name or isActive) must be provided",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (input.name !== undefined) {
    const conflict = await prisma.block.findFirst({
      where: {
        id: { not: blockId },
        campusId: current.campusId,
        name: { equals: input.name, mode: "insensitive" }
      },
      select: { id: true }
    });

    if (conflict) {
      throw new AppError(
        "A block with this name already exists in the selected campus",
        409,
        "BLOCK_ALREADY_EXISTS"
      );
    }
  }

  try {
    const updated = await prisma.block.update({
      where: { id: blockId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {})
      },
      select: BLOCK_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "BLOCK_UPDATED",
      targetType: "Block",
      targetId: updated.id,
      metadata: {
        campusId: updated.campusId,
        name: updated.name,
        isActive: updated.isActive
      }
    });

    return toBlockDto(updated);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A block with this name already exists in the selected campus",
        409,
        "BLOCK_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

// ============================================================================
// Floors (Block -> Floor)
// ============================================================================

export async function listFloorsByBlock(
  actor: UserProfile,
  blockId: string,
  includeInactive = false,
  expectedCampusId?: string
): Promise<FloorDto[]> {
  const block = await prisma.block.findUnique({
    where: { id: blockId },
    select: {
      id: true,
      campusId: true,
      isActive: true,
      campus: { select: { isActive: true } }
    }
  });

  if (
    !block ||
    ((!block.isActive || !block.campus.isActive) &&
      actor.role !== UserRole.ADMIN)
  ) {
    throw new AppError("Block not found", 404, "BLOCK_NOT_FOUND");
  }

  if (expectedCampusId && block.campusId !== expectedCampusId) {
    throw new AppError(
      "Selected block does not belong to the selected campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const showInactive = actor.role === UserRole.ADMIN && includeInactive;
  const rows = await prisma.floor.findMany({
    where: {
      blockId,
      ...(showInactive ? {} : { isActive: true })
    },
    select: FLOOR_SELECT,
    orderBy: { name: "asc" }
  });

  return rows.map(toFloorDto);
}

export async function createFloor(
  actor: UserProfile,
  blockId: string,
  input: CreateFloorInput,
  expectedCampusId?: string
): Promise<FloorDto> {
  if (input.blockId && input.blockId !== blockId) {
    throw new AppError(
      "Block ID in request body does not match block ID in URL",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const block = await prisma.block.findUnique({
    where: { id: blockId },
    select: { id: true, campusId: true }
  });

  if (!block) {
    throw new AppError("Block not found", 404, "BLOCK_NOT_FOUND");
  }

  const campusCheckId = expectedCampusId ?? input.campusId;
  if (campusCheckId && block.campusId !== campusCheckId) {
    throw new AppError(
      "Selected block does not belong to the selected campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const duplicate = await prisma.floor.findFirst({
    where: {
      blockId,
      name: { equals: input.name, mode: "insensitive" }
    },
    select: { id: true }
  });

  if (duplicate) {
    throw new AppError(
      "A floor with this name already exists in the selected block",
      409,
      "FLOOR_ALREADY_EXISTS"
    );
  }

  try {
    const created = await prisma.floor.create({
      data: {
        blockId,
        name: input.name,
        isActive: input.isActive
      },
      select: FLOOR_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "FLOOR_CREATED",
      targetType: "Floor",
      targetId: created.id,
      metadata: {
        blockId: created.blockId,
        name: created.name,
        isActive: created.isActive
      }
    });

    return toFloorDto(created);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A floor with this name already exists in the selected block",
        409,
        "FLOOR_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

export async function updateFloor(
  actor: UserProfile,
  floorId: string,
  input: UpdateFloorInput,
  expectedBlockId?: string
): Promise<FloorDto> {
  const current = await prisma.floor.findUnique({
    where: { id: floorId },
    select: {
      ...FLOOR_SELECT,
      block: { select: { campusId: true } }
    }
  });

  if (!current) {
    throw new AppError("Floor not found", 404, "FLOOR_NOT_FOUND");
  }

  if (expectedBlockId && current.blockId !== expectedBlockId) {
    throw new AppError(
      "Selected floor does not belong to the specified block",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.blockId && input.blockId !== current.blockId) {
    throw new AppError(
      "Floor cannot be reassigned to a different block",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.campusId && input.campusId !== current.block.campusId) {
    throw new AppError(
      "Selected floor does not belong to the specified campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.name === undefined && input.isActive === undefined) {
    throw new AppError(
      "At least one field (name or isActive) must be provided",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (input.name !== undefined) {
    const conflict = await prisma.floor.findFirst({
      where: {
        id: { not: floorId },
        blockId: current.blockId,
        name: { equals: input.name, mode: "insensitive" }
      },
      select: { id: true }
    });

    if (conflict) {
      throw new AppError(
        "A floor with this name already exists in the selected block",
        409,
        "FLOOR_ALREADY_EXISTS"
      );
    }
  }

  try {
    const updated = await prisma.floor.update({
      where: { id: floorId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {})
      },
      select: FLOOR_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "FLOOR_UPDATED",
      targetType: "Floor",
      targetId: updated.id,
      metadata: {
        blockId: updated.blockId,
        name: updated.name,
        isActive: updated.isActive
      }
    });

    return toFloorDto(updated);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A floor with this name already exists in the selected block",
        409,
        "FLOOR_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

// ============================================================================
// Rooms (Floor -> Room/Classroom)
// ============================================================================

export async function listRoomsByFloor(
  actor: UserProfile,
  floorId: string,
  includeInactive = false,
  expectedBlockId?: string
): Promise<RoomDto[]> {
  const floor = await prisma.floor.findUnique({
    where: { id: floorId },
    select: {
      id: true,
      blockId: true,
      isActive: true,
      block: {
        select: {
          isActive: true,
          campus: { select: { isActive: true } }
        }
      }
    }
  });

  if (
    !floor ||
    ((!floor.isActive ||
      !floor.block.isActive ||
      !floor.block.campus.isActive) &&
      actor.role !== UserRole.ADMIN)
  ) {
    throw new AppError("Floor not found", 404, "FLOOR_NOT_FOUND");
  }

  if (expectedBlockId && floor.blockId !== expectedBlockId) {
    throw new AppError(
      "Selected floor does not belong to the selected block",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const showInactive = actor.role === UserRole.ADMIN && includeInactive;
  const rows = await prisma.room.findMany({
    where: {
      floorId,
      ...(showInactive ? {} : { isActive: true })
    },
    select: ROOM_SELECT,
    orderBy: { name: "asc" }
  });

  return rows.map(toRoomDto);
}

export async function createRoom(
  actor: UserProfile,
  floorId: string,
  input: CreateRoomInput,
  expectedBlockId?: string,
  expectedCampusId?: string
): Promise<RoomDto> {
  if (input.floorId && input.floorId !== floorId) {
    throw new AppError(
      "Floor ID in request body does not match floor ID in URL",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const floor = await prisma.floor.findUnique({
    where: { id: floorId },
    select: {
      id: true,
      blockId: true,
      block: {
        select: { campusId: true }
      }
    }
  });

  if (!floor) {
    throw new AppError("Floor not found", 404, "FLOOR_NOT_FOUND");
  }

  const blockCheckId = expectedBlockId ?? input.blockId;
  if (blockCheckId && floor.blockId !== blockCheckId) {
    throw new AppError(
      "Selected floor does not belong to the selected block",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const campusCheckId = expectedCampusId ?? input.campusId;
  if (campusCheckId && floor.block.campusId !== campusCheckId) {
    throw new AppError(
      "Selected floor does not belong to the selected campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const duplicate = await prisma.room.findFirst({
    where: {
      floorId,
      name: { equals: input.name, mode: "insensitive" }
    },
    select: { id: true }
  });

  if (duplicate) {
    throw new AppError(
      "A room with this name already exists on the selected floor",
      409,
      "ROOM_ALREADY_EXISTS"
    );
  }

  try {
    const created = await prisma.room.create({
      data: {
        floorId,
        name: input.name,
        isActive: input.isActive
      },
      select: ROOM_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "ROOM_CREATED",
      targetType: "Room",
      targetId: created.id,
      metadata: {
        floorId: created.floorId,
        name: created.name,
        isActive: created.isActive
      }
    });

    return toRoomDto(created);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A room with this name already exists on the selected floor",
        409,
        "ROOM_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

export async function updateRoom(
  actor: UserProfile,
  roomId: string,
  input: UpdateRoomInput,
  expectedFloorId?: string
): Promise<RoomDto> {
  const current = await prisma.room.findUnique({
    where: { id: roomId },
    select: {
      ...ROOM_SELECT,
      floor: {
        select: {
          blockId: true,
          block: { select: { campusId: true } }
        }
      }
    }
  });

  if (!current) {
    throw new AppError("Room not found", 404, "ROOM_NOT_FOUND");
  }

  if (expectedFloorId && current.floorId !== expectedFloorId) {
    throw new AppError(
      "Selected room does not belong to the specified floor",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.floorId && input.floorId !== current.floorId) {
    throw new AppError(
      "Room cannot be reassigned to a different floor",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.blockId && input.blockId !== current.floor.blockId) {
    throw new AppError(
      "Selected room does not belong to the specified block",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.campusId && input.campusId !== current.floor.block.campusId) {
    throw new AppError(
      "Selected room does not belong to the specified campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (input.name === undefined && input.isActive === undefined) {
    throw new AppError(
      "At least one field (name or isActive) must be provided",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (input.name !== undefined) {
    const conflict = await prisma.room.findFirst({
      where: {
        id: { not: roomId },
        floorId: current.floorId,
        name: { equals: input.name, mode: "insensitive" }
      },
      select: { id: true }
    });

    if (conflict) {
      throw new AppError(
        "A room with this name already exists on the selected floor",
        409,
        "ROOM_ALREADY_EXISTS"
      );
    }
  }

  try {
    const updated = await prisma.room.update({
      where: { id: roomId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {})
      },
      select: ROOM_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "ROOM_UPDATED",
      targetType: "Room",
      targetId: updated.id,
      metadata: {
        floorId: updated.floorId,
        name: updated.name,
        isActive: updated.isActive
      }
    });

    return toRoomDto(updated);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A room with this name already exists on the selected floor",
        409,
        "ROOM_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

// ============================================================================
// Maintenance Categories
// ============================================================================

export async function listCategories(
  actor: UserProfile,
  includeInactive = false
): Promise<MaintenanceCategoryDto[]> {
  const showInactive = actor.role === UserRole.ADMIN && includeInactive;
  const rows = await prisma.maintenanceCategory.findMany({
    where: showInactive ? {} : { isActive: true },
    select: CATEGORY_SELECT,
    orderBy: { name: "asc" }
  });

  return rows.map(toMaintenanceCategoryDto);
}

export async function getCategoryById(
  actor: UserProfile,
  categoryId: string
): Promise<MaintenanceCategoryDto> {
  const row = await prisma.maintenanceCategory.findUnique({
    where: { id: categoryId },
    select: CATEGORY_SELECT
  });

  if (!row || (!row.isActive && actor.role !== UserRole.ADMIN)) {
    throw new AppError("Category not found", 404, "CATEGORY_NOT_FOUND");
  }

  return toMaintenanceCategoryDto(row);
}

export async function createCategory(
  actor: UserProfile,
  input: CreateCategoryInput
): Promise<MaintenanceCategoryDto> {
  const existing = await prisma.maintenanceCategory.findFirst({
    where: {
      name: { equals: input.name, mode: "insensitive" }
    },
    select: { id: true }
  });

  if (existing) {
    throw new AppError(
      "A maintenance category with this name already exists",
      409,
      "CATEGORY_ALREADY_EXISTS"
    );
  }

  try {
    const created = await prisma.maintenanceCategory.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        isActive: input.isActive
      },
      select: CATEGORY_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "CATEGORY_CREATED",
      targetType: "MaintenanceCategory",
      targetId: created.id,
      metadata: {
        name: created.name,
        isActive: created.isActive
      }
    });

    return toMaintenanceCategoryDto(created);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A maintenance category with this name already exists",
        409,
        "CATEGORY_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

export async function updateCategory(
  actor: UserProfile,
  categoryId: string,
  input: UpdateCategoryInput
): Promise<MaintenanceCategoryDto> {
  const current = await prisma.maintenanceCategory.findUnique({
    where: { id: categoryId },
    select: CATEGORY_SELECT
  });

  if (!current) {
    throw new AppError("Category not found", 404, "CATEGORY_NOT_FOUND");
  }

  if (input.name !== undefined) {
    const conflict = await prisma.maintenanceCategory.findFirst({
      where: {
        id: { not: categoryId },
        name: { equals: input.name, mode: "insensitive" }
      },
      select: { id: true }
    });

    if (conflict) {
      throw new AppError(
        "A maintenance category with this name already exists",
        409,
        "CATEGORY_ALREADY_EXISTS"
      );
    }
  }

  try {
    const updated = await prisma.maintenanceCategory.update({
      where: { id: categoryId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {})
      },
      select: CATEGORY_SELECT
    });

    await recordAuditLog({
      actorUserId: actor.id,
      action: "CATEGORY_UPDATED",
      targetType: "MaintenanceCategory",
      targetId: updated.id,
      metadata: {
        name: updated.name,
        isActive: updated.isActive
      }
    });

    return toMaintenanceCategoryDto(updated);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(
        "A maintenance category with this name already exists",
        409,
        "CATEGORY_ALREADY_EXISTS"
      );
    }
    throw err;
  }
}

// ============================================================================
// Location Hierarchy Validation (Campus -> Block -> Floor -> Room)
// ============================================================================

/**
 * Validates that a selected location combination satisfies:
 * - Campus exists and is active.
 * - Optional levels are not skipped (floor requires block; room requires block + floor).
 * - Selected block exists, is active, and belongs to the selected campus.
 * - Selected floor exists, is active, and belongs to the selected block.
 * - Selected room exists, is active, and belongs to the selected floor.
 *
 * Supports optional lower levels (e.g. Campus only, Campus+Block, Campus+Block+Floor,
 * or full Campus+Block+Floor+Room) and common-area descriptions via `additionalLocationDetails`.
 */
export async function validateLocationHierarchy(
  input: ValidateLocationHierarchyInput
): Promise<ValidatedLocationHierarchyDto> {
  const { campusId, blockId, floorId, roomId, additionalLocationDetails } = input;

  // 1. Check for skipped parent levels
  if (floorId && !blockId) {
    throw new AppError(
      "Cannot select a floor without selecting its parent block",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (roomId && (!floorId || !blockId)) {
    throw new AppError(
      "Cannot select a room without selecting its parent block and floor",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  // 2. Verify Campus exists and is active
  const campus = await prisma.campus.findUnique({
    where: { id: campusId },
    select: {
      id: true,
      name: true,
      code: true,
      isActive: true
    }
  });

  if (!campus || !campus.isActive) {
    throw new AppError(
      "Selected campus does not exist or is inactive",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  // 3. Verify Block if provided
  let validatedBlock: ValidatedLocationHierarchyDto["block"] = null;
  if (blockId) {
    const block = await prisma.block.findUnique({
      where: { id: blockId },
      select: {
        id: true,
        campusId: true,
        name: true,
        isActive: true
      }
    });

    if (!block || !block.isActive) {
      throw new AppError(
        "Selected block does not exist or is inactive",
        400,
        "INVALID_LOCATION_HIERARCHY"
      );
    }

    if (block.campusId !== campus.id) {
      throw new AppError(
        "Selected block does not belong to the selected campus",
        400,
        "INVALID_LOCATION_HIERARCHY"
      );
    }

    validatedBlock = {
      id: block.id,
      campusId: block.campusId,
      name: block.name
    };
  }

  // 4. Verify Floor if provided
  let validatedFloor: ValidatedLocationHierarchyDto["floor"] = null;
  if (floorId && validatedBlock) {
    const floor = await prisma.floor.findUnique({
      where: { id: floorId },
      select: {
        id: true,
        blockId: true,
        name: true,
        isActive: true
      }
    });

    if (!floor || !floor.isActive) {
      throw new AppError(
        "Selected floor does not exist or is inactive",
        400,
        "INVALID_LOCATION_HIERARCHY"
      );
    }

    if (floor.blockId !== validatedBlock.id) {
      throw new AppError(
        "Selected floor does not belong to the selected block",
        400,
        "INVALID_LOCATION_HIERARCHY"
      );
    }

    validatedFloor = {
      id: floor.id,
      blockId: floor.blockId,
      name: floor.name
    };
  }

  // 5. Verify Room if provided
  let validatedRoom: ValidatedLocationHierarchyDto["room"] = null;
  if (roomId && validatedFloor) {
    const room = await prisma.room.findUnique({
      where: { id: roomId },
      select: {
        id: true,
        floorId: true,
        name: true,
        isActive: true
      }
    });

    if (!room || !room.isActive) {
      throw new AppError(
        "Selected room does not exist or is inactive",
        400,
        "INVALID_LOCATION_HIERARCHY"
      );
    }

    if (room.floorId !== validatedFloor.id) {
      throw new AppError(
        "Selected room does not belong to the selected floor",
        400,
        "INVALID_LOCATION_HIERARCHY"
      );
    }

    validatedRoom = {
      id: room.id,
      floorId: room.floorId,
      name: room.name
    };
  }

  return {
    campus: {
      id: campus.id,
      name: campus.name,
      code: campus.code
    },
    block: validatedBlock,
    floor: validatedFloor,
    room: validatedRoom,
    additionalLocationDetails: additionalLocationDetails
      ? additionalLocationDetails.trim() || null
      : null
  };
}

