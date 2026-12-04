import { z } from "zod";

export const uuidSchema = z.string().uuid("Must be a valid UUID");

export const campusIdParamSchema = z.object({
  campusId: uuidSchema
});

export const blockIdParamSchema = z.object({
  blockId: uuidSchema,
  campusId: uuidSchema.optional()
});

export const floorIdParamSchema = z.object({
  floorId: uuidSchema,
  blockId: uuidSchema.optional(),
  campusId: uuidSchema.optional()
});

export const roomIdParamSchema = z.object({
  roomId: uuidSchema,
  floorId: uuidSchema.optional(),
  blockId: uuidSchema.optional(),
  campusId: uuidSchema.optional()
});

export const categoryIdParamSchema = z.object({
  categoryId: uuidSchema
});

export const listReferenceQuerySchema = z.object({
  includeInactive: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((val) => val === true || val === "true")
});

export type ListReferenceQuery = z.infer<typeof listReferenceQuerySchema>;

export const createCampusSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Campus name must be at least 2 characters")
      .max(120, "Campus name must not exceed 120 characters"),
    code: z
      .string()
      .trim()
      .min(2, "Campus code must be at least 2 characters")
      .max(20, "Campus code must not exceed 20 characters")
      .transform((val) => val.toUpperCase())
      .refine(
        (val) => /^[A-Z0-9_-]+$/.test(val),
        "Campus code may only contain uppercase letters, numbers, hyphens, and underscores"
      ),
    isActive: z.boolean().optional().default(true)
  })
  .strict();

export type CreateCampusInput = z.infer<typeof createCampusSchema>;

export const updateCampusSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Campus name must be at least 2 characters")
      .max(120, "Campus name must not exceed 120 characters")
      .optional(),
    code: z
      .string()
      .trim()
      .min(2, "Campus code must be at least 2 characters")
      .max(20, "Campus code must not exceed 20 characters")
      .transform((val) => val.toUpperCase())
      .refine(
        (val) => /^[A-Z0-9_-]+$/.test(val),
        "Campus code may only contain uppercase letters, numbers, hyphens, and underscores"
      )
      .optional(),
    isActive: z.boolean().optional()
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.code !== undefined ||
      data.isActive !== undefined,
    { message: "At least one field (name, code, or isActive) must be provided" }
  );

export type UpdateCampusInput = z.infer<typeof updateCampusSchema>;

export const createBlockSchema = z
  .object({
    campusId: uuidSchema.optional(),
    name: z
      .string()
      .trim()
      .min(1, "Block name is required")
      .max(120, "Block name must not exceed 120 characters"),
    isActive: z.boolean().optional().default(true)
  })
  .strict();

export type CreateBlockInput = z.infer<typeof createBlockSchema>;

export const updateBlockSchema = z
  .object({
    campusId: uuidSchema.optional(),
    name: z
      .string()
      .trim()
      .min(1, "Block name cannot be empty")
      .max(120, "Block name must not exceed 120 characters")
      .optional(),
    isActive: z.boolean().optional()
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.isActive !== undefined ||
      data.campusId !== undefined,
    { message: "At least one field (name or isActive) must be provided" }
  );

export type UpdateBlockInput = z.infer<typeof updateBlockSchema>;

export const createFloorSchema = z
  .object({
    campusId: uuidSchema.optional(),
    blockId: uuidSchema.optional(),
    name: z
      .string()
      .trim()
      .min(1, "Floor name is required")
      .max(120, "Floor name must not exceed 120 characters"),
    isActive: z.boolean().optional().default(true)
  })
  .strict();

export type CreateFloorInput = z.infer<typeof createFloorSchema>;

export const updateFloorSchema = z
  .object({
    campusId: uuidSchema.optional(),
    blockId: uuidSchema.optional(),
    name: z
      .string()
      .trim()
      .min(1, "Floor name cannot be empty")
      .max(120, "Floor name must not exceed 120 characters")
      .optional(),
    isActive: z.boolean().optional()
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.isActive !== undefined ||
      data.blockId !== undefined ||
      data.campusId !== undefined,
    { message: "At least one field (name or isActive) must be provided" }
  );

export type UpdateFloorInput = z.infer<typeof updateFloorSchema>;

export const createRoomSchema = z
  .object({
    campusId: uuidSchema.optional(),
    blockId: uuidSchema.optional(),
    floorId: uuidSchema.optional(),
    name: z
      .string()
      .trim()
      .min(1, "Room name is required")
      .max(120, "Room name must not exceed 120 characters"),
    isActive: z.boolean().optional().default(true)
  })
  .strict();

export type CreateRoomInput = z.infer<typeof createRoomSchema>;

export const updateRoomSchema = z
  .object({
    campusId: uuidSchema.optional(),
    blockId: uuidSchema.optional(),
    floorId: uuidSchema.optional(),
    name: z
      .string()
      .trim()
      .min(1, "Room name cannot be empty")
      .max(120, "Room name must not exceed 120 characters")
      .optional(),
    isActive: z.boolean().optional()
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.isActive !== undefined ||
      data.floorId !== undefined ||
      data.blockId !== undefined ||
      data.campusId !== undefined,
    { message: "At least one field (name or isActive) must be provided" }
  );

export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;

export const createCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Category name must be at least 2 characters")
      .max(100, "Category name must not exceed 100 characters"),
    description: z
      .string()
      .trim()
      .max(500, "Category description must not exceed 500 characters")
      .nullable()
      .optional(),
    isActive: z.boolean().optional().default(true)
  })
  .strict();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Category name must be at least 2 characters")
      .max(100, "Category name must not exceed 100 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "Category description must not exceed 500 characters")
      .nullable()
      .optional(),
    isActive: z.boolean().optional()
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.isActive !== undefined,
    { message: "At least one field (name, description, or isActive) must be provided" }
  );

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const validateLocationHierarchySchema = z
  .object({
    campusId: uuidSchema,
    blockId: uuidSchema.nullable().optional(),
    floorId: uuidSchema.nullable().optional(),
    roomId: uuidSchema.nullable().optional(),
    additionalLocationDetails: z
      .string()
      .trim()
      .max(500, "Additional location details must not exceed 500 characters")
      .nullable()
      .optional()
  })
  .strict();

export type ValidateLocationHierarchyInput = z.infer<
  typeof validateLocationHierarchySchema
>;

