import type { Request, Response, NextFunction } from "express";

import configEnv from "@configs/env";
import tokenService from "@services/auth/token.service";
import accessControlService from "@services/auth/access-control.service";
import User from "@models/user.model";
import AppError from "@shared-errors/app.error";

class AuthMiddleware {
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
      const payload = tokenService.verifyAccessToken(accessToken);

      const user = await User.findById(payload.userId);

      if (!user || user.status !== "active") {
        throw new AppError("User account is not available", 401);
      }

      if (payload.tokenVersion !== (user.tokenVersion ?? 0)) {
        throw new AppError("Session is no longer valid. Please sign in again.", 401);
      }

      if (!user.businessId) {
        throw new AppError("User business is not available", 403);
      }

      const access = await accessControlService.resolveAccess(user);

      // While a business has no active subscription, only the owner billing
      // portal (and auth/me for bootstrapping the session) is reachable.
      const requestPath = req.originalUrl.split("?")[0] ?? "";
      const subscriptionPath = `${configEnv.API_BASE_PATH}/subscription`;
      const subscriptionAllowed =
        requestPath === `${configEnv.API_BASE_PATH}/auth/me` ||
        requestPath === subscriptionPath ||
        requestPath.startsWith(`${subscriptionPath}/`);

      if (access.subscription.status !== "active" && !subscriptionAllowed) {
        throw new AppError(
          "An active subscription is required to access this resource. Please visit Subscription to choose a plan.",
          403,
        );
      }

      req.auth = {
        userId: user._id.toString(),
        email: user.email,
        businessId: user.businessId.toString(),
        isOwner: access.isOwner,
        permissions: access.permissions,
        role: access.role,
      };

      next();
    } catch (error) {
      next(error);
    }
  }
}

export default new AuthMiddleware();
