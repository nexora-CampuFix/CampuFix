import { Prisma } from "@prisma/client";

const LOCATION_AND_CATEGORY_SELECT = {
  categoryId: true,
  category: {
    select: {
      id: true,
      name: true,
      description: true
    }
  },
  campusId: true,
  campus: {
    select: {
      id: true,
      name: true,
      code: true
    }
  },
  blockId: true,
  block: {
    select: {
      id: true,
      name: true
    }
  },
  floorId: true,
  floor: {
    select: {
      id: true,
      name: true
    }
  },
  roomId: true,
  room: {
    select: {
      id: true,
      name: true
    }
  }
} as const;

const ASSIGNED_TECHNICIAN_SELECT = {
  assignedTechnicianId: true,
  assignedTechnician: {
    select: {
      id: true,
      displayName: true
    }
  }
} as const;

/**
 * Explicit Prisma select for TECHNICIAN requests.
 * Explicitly omits `requesterId`, `requester`, and status history `actorUserId`/`actor`
 * so reporter identity is never fetched into technician query results.
 */
const ATTACHMENTS_SELECT = {
  attachments: {
    select: {
      id: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true
    },
    orderBy: { createdAt: "asc" as const }
  }
} as const;

export const TECHNICIAN_REQUEST_SELECT = {
  id: true,
  requestNumber: true,
  title: true,
  description: true,
  ...LOCATION_AND_CATEGORY_SELECT,
  ...ATTACHMENTS_SELECT,
  additionalLocationDetails: true,
  ...ASSIGNED_TECHNICIAN_SELECT,
  status: true,
  priority: true,
  resolutionNotes: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
  closedAt: true,
  statusHistories: {
    select: {
      id: true,
      requestId: true,
      previousStatus: true,
      newStatus: true,
      note: true,
      createdAt: true
    },
    orderBy: { createdAt: "asc" as const }
  },
  assignmentHistories: {
    select: {
      id: true,
      requestId: true,
      previousTechnicianId: true,
      previousTechnician: {
        select: {
          id: true,
          displayName: true
        }
      },
      newTechnicianId: true,
      newTechnician: {
        select: {
          id: true,
          displayName: true
        }
      },
      createdAt: true
    },
    orderBy: { createdAt: "asc" as const }
  }
} satisfies Prisma.MaintenanceRequestSelect;

/**
 * Explicit Prisma select for STUDENT_STAFF own requests.
 */
export const STUDENT_REQUEST_SELECT = {
  id: true,
  requestNumber: true,
  title: true,
  description: true,
  ...LOCATION_AND_CATEGORY_SELECT,
  ...ATTACHMENTS_SELECT,
  additionalLocationDetails: true,
  requesterId: true,
  ...ASSIGNED_TECHNICIAN_SELECT,
  status: true,
  priority: true,
  resolutionNotes: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
  closedAt: true,
  statusHistories: {
    select: {
      id: true,
      requestId: true,
      previousStatus: true,
      newStatus: true,
      note: true,
      createdAt: true
    },
    orderBy: { createdAt: "asc" as const }
  }
} satisfies Prisma.MaintenanceRequestSelect;

/**
 * Explicit Prisma select for ADMIN requests (includes reporter identity).
 */
export const ADMIN_REQUEST_SELECT = {
  id: true,
  requestNumber: true,
  title: true,
  description: true,
  ...LOCATION_AND_CATEGORY_SELECT,
  ...ATTACHMENTS_SELECT,
  additionalLocationDetails: true,
  requesterId: true,
  requester: {
    select: {
      id: true,
      email: true,
      displayName: true,
      role: true
    }
  },
  ...ASSIGNED_TECHNICIAN_SELECT,
  status: true,
  priority: true,
  resolutionNotes: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
  closedAt: true,
  statusHistories: {
    select: {
      id: true,
      requestId: true,
      actorUserId: true,
      actor: {
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true
        }
      },
      previousStatus: true,
      newStatus: true,
      note: true,
      createdAt: true
    },
    orderBy: { createdAt: "asc" as const }
  },
  assignmentHistories: {
    select: {
      id: true,
      requestId: true,
      actorUserId: true,
      actor: {
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true
        }
      },
      previousTechnicianId: true,
      previousTechnician: {
        select: {
          id: true,
          displayName: true
        }
      },
      newTechnicianId: true,
      newTechnician: {
        select: {
          id: true,
          displayName: true
        }
      },
      createdAt: true
    },
    orderBy: { createdAt: "asc" as const }
  }
} satisfies Prisma.MaintenanceRequestSelect;

export type TechnicianRequestRow = Prisma.MaintenanceRequestGetPayload<{
  select: typeof TECHNICIAN_REQUEST_SELECT;
}>;

export type StudentRequestRow = Prisma.MaintenanceRequestGetPayload<{
  select: typeof STUDENT_REQUEST_SELECT;
}>;

export type AdminRequestRow = Prisma.MaintenanceRequestGetPayload<{
  select: typeof ADMIN_REQUEST_SELECT;
}>;

