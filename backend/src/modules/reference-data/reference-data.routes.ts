import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAdmin } from "../../middleware/authorize.js";
import {
  handleCreateBlock,
  handleCreateCampus,
  handleCreateCategory,
  handleCreateFloor,
  handleCreateRoom,
  handleGetCampusById,
  handleGetCategoryById,
  handleListBlocksByCampus,
  handleListCampuses,
  handleListCategories,
  handleListFloorsByBlock,
  handleListRoomsByFloor,
  handleUpdateBlock,
  handleUpdateCampus,
  handleUpdateCategory,
  handleUpdateFloor,
  handleUpdateRoom,
  handleValidateLocationHierarchy
} from "./reference-data.controller.js";

// ============================================================================
// Campuses Router (/api/v1/campuses & /api/v1/admin/campuses)
// ============================================================================
export const campusesRouter = Router();
campusesRouter.use(authenticate);

campusesRouter.get("/", handleListCampuses);
campusesRouter.get("/:campusId", handleGetCampusById);
campusesRouter.post("/", requireAdmin, handleCreateCampus);
campusesRouter.patch("/:campusId", requireAdmin, handleUpdateCampus);

// Nested blocks under campus
campusesRouter.get("/:campusId/blocks", handleListBlocksByCampus);
campusesRouter.post("/:campusId/blocks", requireAdmin, handleCreateBlock);
campusesRouter.patch(
  "/:campusId/blocks/:blockId",
  requireAdmin,
  handleUpdateBlock
);
campusesRouter.get(
  "/:campusId/blocks/:blockId/floors",
  handleListFloorsByBlock
);
campusesRouter.post(
  "/:campusId/blocks/:blockId/floors",
  requireAdmin,
  handleCreateFloor
);

// ============================================================================
// Blocks Router (/api/v1/blocks & /api/v1/admin/blocks)
// ============================================================================
export const blocksRouter = Router();
blocksRouter.use(authenticate);

blocksRouter.post("/", requireAdmin, handleCreateBlock);
blocksRouter.patch("/:blockId", requireAdmin, handleUpdateBlock);

// Nested floors under block
blocksRouter.get("/:blockId/floors", handleListFloorsByBlock);
blocksRouter.post("/:blockId/floors", requireAdmin, handleCreateFloor);
blocksRouter.patch(
  "/:blockId/floors/:floorId",
  requireAdmin,
  handleUpdateFloor
);
blocksRouter.get(
  "/:blockId/floors/:floorId/rooms",
  handleListRoomsByFloor
);
blocksRouter.post(
  "/:blockId/floors/:floorId/rooms",
  requireAdmin,
  handleCreateRoom
);

// ============================================================================
// Floors Router (/api/v1/floors & /api/v1/admin/floors)
// ============================================================================
export const floorsRouter = Router();
floorsRouter.use(authenticate);

floorsRouter.post("/", requireAdmin, handleCreateFloor);
floorsRouter.patch("/:floorId", requireAdmin, handleUpdateFloor);

// Nested rooms under floor
floorsRouter.get("/:floorId/rooms", handleListRoomsByFloor);
floorsRouter.post("/:floorId/rooms", requireAdmin, handleCreateRoom);
floorsRouter.patch(
  "/:floorId/rooms/:roomId",
  requireAdmin,
  handleUpdateRoom
);

// ============================================================================
// Rooms Router (/api/v1/rooms & /api/v1/admin/rooms)
// ============================================================================
export const roomsRouter = Router();
roomsRouter.use(authenticate);

roomsRouter.post("/", requireAdmin, handleCreateRoom);
roomsRouter.patch("/:roomId", requireAdmin, handleUpdateRoom);

// ============================================================================
// Categories Router (/api/v1/categories & /api/v1/admin/categories)
// ============================================================================
export const categoriesRouter = Router();
categoriesRouter.use(authenticate);

categoriesRouter.get("/", handleListCategories);
categoriesRouter.get("/:categoryId", handleGetCategoryById);
categoriesRouter.post("/", requireAdmin, handleCreateCategory);
categoriesRouter.patch("/:categoryId", requireAdmin, handleUpdateCategory);

// ============================================================================
// Locations Validation Router (/api/v1/locations)
// ============================================================================
export const locationsRouter = Router();
locationsRouter.use(authenticate);

locationsRouter.post("/validate", handleValidateLocationHierarchy);

