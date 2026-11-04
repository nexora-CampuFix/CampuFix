import { Request, Response, NextFunction } from "express";
import { getAuthenticatedProfile } from "../../middleware/authorize.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  blockIdParamSchema,
  campusIdParamSchema,
  categoryIdParamSchema,
  createBlockSchema,
  createCampusSchema,
  createCategorySchema,
  createFloorSchema,
  createRoomSchema,
  floorIdParamSchema,
  listReferenceQuerySchema,
  roomIdParamSchema,
  updateBlockSchema,
  updateCampusSchema,
  updateCategorySchema,
  updateFloorSchema,
  updateRoomSchema,
  uuidSchema,
  validateLocationHierarchySchema
} from "./reference-data.schema.js";
import {
  createBlock,
  createCampus,
  createCategory,
  createFloor,
  createRoom,
  getCampusById,
  getCategoryById,
  listBlocksByCampus,
  listCampuses,
  listCategories,
  listFloorsByBlock,
  listRoomsByFloor,
  updateBlock,
  updateCampus,
  updateCategory,
  updateFloor,
  updateRoom,
  validateLocationHierarchy
} from "./reference-data.service.js";

// ============================================================================
// Campuses
// ============================================================================

export async function handleListCampuses(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { includeInactive } = listReferenceQuerySchema.parse(req.query);
    const campuses = await listCampuses(actor, includeInactive);
    res.status(200).json({ data: { campuses } });
  } catch (err) {
    next(err);
  }
}

export async function handleGetCampusById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { campusId } = campusIdParamSchema.parse(req.params);
    const campus = await getCampusById(actor, campusId);
    res.status(200).json({ data: { campus } });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateCampus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const input = createCampusSchema.parse(req.body);
    const campus = await createCampus(actor, input);
    res.status(201).json({ data: { campus } });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateCampus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { campusId } = campusIdParamSchema.parse(req.params);
    const input = updateCampusSchema.parse(req.body);
    const campus = await updateCampus(actor, campusId, input);
    res.status(200).json({ data: { campus } });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// Blocks
// ============================================================================

export async function handleListBlocksByCampus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { campusId } = campusIdParamSchema.parse(req.params);
    const { includeInactive } = listReferenceQuerySchema.parse(req.query);
    const blocks = await listBlocksByCampus(actor, campusId, includeInactive);
    res.status(200).json({ data: { blocks } });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateBlock(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const input = createBlockSchema.parse(req.body);
    const rawCampusId = req.params.campusId ?? input.campusId;

    if (!rawCampusId) {
      throw new AppError(
        "campusId is required to create a block",
        400,
        "VALIDATION_ERROR"
      );
    }

    const campusId = uuidSchema.parse(rawCampusId);
    const block = await createBlock(actor, campusId, input);
    res.status(201).json({ data: { block } });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateBlock(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { blockId, campusId } = blockIdParamSchema.parse(req.params);
    const input = updateBlockSchema.parse(req.body);
    const block = await updateBlock(actor, blockId, input, campusId);
    res.status(200).json({ data: { block } });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// Floors
// ============================================================================

export async function handleListFloorsByBlock(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { blockId, campusId } = blockIdParamSchema.parse(req.params);
    const { includeInactive } = listReferenceQuerySchema.parse(req.query);
    const floors = await listFloorsByBlock(
      actor,
      blockId,
      includeInactive,
      campusId
    );
    res.status(200).json({ data: { floors } });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateFloor(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const input = createFloorSchema.parse(req.body);
    const rawBlockId = req.params.blockId ?? input.blockId;

    if (!rawBlockId) {
      throw new AppError(
        "blockId is required to create a floor",
        400,
        "VALIDATION_ERROR"
      );
    }

    const blockId = uuidSchema.parse(rawBlockId);
    const expectedCampusId = req.params.campusId
      ? uuidSchema.parse(req.params.campusId)
      : undefined;

    const floor = await createFloor(actor, blockId, input, expectedCampusId);
    res.status(201).json({ data: { floor } });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateFloor(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { floorId, blockId } = floorIdParamSchema.parse(req.params);
    const input = updateFloorSchema.parse(req.body);
    const floor = await updateFloor(actor, floorId, input, blockId);
    res.status(200).json({ data: { floor } });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// Rooms
// ============================================================================

export async function handleListRoomsByFloor(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { floorId, blockId } = floorIdParamSchema.parse(req.params);
    const { includeInactive } = listReferenceQuerySchema.parse(req.query);
    const rooms = await listRoomsByFloor(actor, floorId, includeInactive, blockId);
    res.status(200).json({ data: { rooms } });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateRoom(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const input = createRoomSchema.parse(req.body);
    const rawFloorId = req.params.floorId ?? input.floorId;

    if (!rawFloorId) {
      throw new AppError(
        "floorId is required to create a room",
        400,
        "VALIDATION_ERROR"
      );
    }

    const floorId = uuidSchema.parse(rawFloorId);
    const expectedBlockId = req.params.blockId
      ? uuidSchema.parse(req.params.blockId)
      : undefined;
    const expectedCampusId = req.params.campusId
      ? uuidSchema.parse(req.params.campusId)
      : undefined;

    const room = await createRoom(
      actor,
      floorId,
      input,
      expectedBlockId,
      expectedCampusId
    );
    res.status(201).json({ data: { room } });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateRoom(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { roomId, floorId } = roomIdParamSchema.parse(req.params);
    const input = updateRoomSchema.parse(req.body);
    const room = await updateRoom(actor, roomId, input, floorId);
    res.status(200).json({ data: { room } });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// Maintenance Categories
// ============================================================================

export async function handleListCategories(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { includeInactive } = listReferenceQuerySchema.parse(req.query);
    const categories = await listCategories(actor, includeInactive);
    res.status(200).json({ data: { categories } });
  } catch (err) {
    next(err);
  }
}

export async function handleGetCategoryById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { categoryId } = categoryIdParamSchema.parse(req.params);
    const category = await getCategoryById(actor, categoryId);
    res.status(200).json({ data: { category } });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateCategory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const input = createCategorySchema.parse(req.body);
    const category = await createCategory(actor, input);
    res.status(201).json({ data: { category } });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateCategory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { categoryId } = categoryIdParamSchema.parse(req.params);
    const input = updateCategorySchema.parse(req.body);
    const category = await updateCategory(actor, categoryId, input);
    res.status(200).json({ data: { category } });
  } catch (err) {
    next(err);
  }
}

// ============================================================================
// Location Hierarchy Validation
// ============================================================================

export async function handleValidateLocationHierarchy(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    getAuthenticatedProfile(req);
    const input = validateLocationHierarchySchema.parse(req.body);
    const location = await validateLocationHierarchy(input);
    res.status(200).json({
      data: {
        valid: true,
        location
      }
    });
  } catch (err) {
    next(err);
  }
}

