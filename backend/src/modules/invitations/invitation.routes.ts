import { Router, Request, Response, NextFunction } from "express";
import { UserRole } from "@prisma/client";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireRole } from "../../middleware/authorize.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  createInvitationSchema,
  acceptInvitationSchema,
  validateInvitationSchema
} from "./invitation.schema.js";
import {
  createTechnicianInvitation,
  acceptInvitation,
  validateInvitationToken
} from "./invitation.service.js";

/** Admin-only: POST /api/v1/admin/invitations */
export const adminInvitationsRouter = Router();
adminInvitationsRouter.post(
  "/",
  authenticate,
  requireRole(UserRole.ADMIN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createInvitationSchema.parse(req.body);
      if (!req.userProfile) throw new AppError("Authentication required", 401, "UNAUTHORIZED");
      const result = await createTechnicianInvitation(input, req.userProfile.id);
      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);

/** Public: GET/POST /api/v1/auth/invitations/... (token is the credential) */
export const publicInvitationsRouter = Router();
publicInvitationsRouter.get("/validate", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token } = validateInvitationSchema.parse(req.query);
    res.status(200).json({ data: await validateInvitationToken(token) });
  } catch (err) {
    next(err);
  }
});
publicInvitationsRouter.post("/accept", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = acceptInvitationSchema.parse(req.body);
    res.status(201).json({ data: { user: await acceptInvitation(input) } });
  } catch (err) {
    next(err);
  }
});

