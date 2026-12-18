import type { Request, Response, NextFunction } from "express";
import AppError from "@shared-errors/app.error";

class PermissionMiddleware {
  readonly requirePermission = (permission: string) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
      try {
        if (!req.auth) {
          throw new AppError("Authentication required", 401);
        }

        if (!req.auth.permissions.includes(permission)) {
          throw new AppError(
            "You do not have permission to access this resource.",
            403,
          );
        }

        next();
      } catch (error) {
        next(error);
      }
    };
  };

  readonly requireAnyPermission = (permissions: string[]) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
      try {
        if (!req.auth) {
          throw new AppError("Authentication required", 401);
        }

        if (
          !permissions.some((permission) =>
            req.auth!.permissions.includes(permission),
          )
        ) {
          throw new AppError(
            "You do not have permission to access this resource.",
            403,
          );
        }

        next();
      } catch (error) {
        next(error);
      }
    };
  };

  readonly requireOwner = (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): void => {
    try {
      if (!req.auth) {
        throw new AppError("Authentication required", 401);
      }

      if (!req.auth.isOwner) {
        throw new AppError(
          "Only the business owner can access this resource.",
          403,
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

export default new PermissionMiddleware();
