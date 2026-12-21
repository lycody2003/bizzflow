import type { Request, Response, NextFunction } from "express";

import SuperAdmin from "@models/super-admin.model";
import AppError from "@shared-errors/app.error";
import tokenService from "@services/auth/token.service";

class SuperAdminAuthMiddleware {
  async authenticate(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const authorization = req.headers.authorization;

      if (!authorization?.startsWith("Bearer ")) {
        throw new AppError("Authentication required", 401);
      }

      const accessToken = authorization.slice(7);
      const payload = tokenService.verifySuperAdminAccessToken(accessToken);

      const admin = await SuperAdmin.findById(payload.userId).select(
        "firstName lastName email status tokenVersion",
      );

      if (!admin || admin.status !== "active") {
        throw new AppError("Super admin account is not available", 401);
      }

      if (payload.tokenVersion !== (admin.tokenVersion ?? 0)) {
        throw new AppError("Super admin session is no longer valid. Please sign in again.", 401);
      }

      req.superAdmin = {
        id: admin._id.toString(),
        email: admin.email,
        firstName: admin.firstName,
        lastName: admin.lastName,
      };

      next();
    } catch (error) {
      next(error);
    }
  }
}

export default new SuperAdminAuthMiddleware();
