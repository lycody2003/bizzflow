import type { Request, Response, NextFunction } from "express";

import roleService from "@services/role/role.service";
import responseHelper from "@shared-helpers/response.helper";

class RoleController {
  async create(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const role = await roleService.create(
        req.auth!.userId,
        req.auth!.businessId,
        res.locals.validated.body,
      );

      return responseHelper.success(
        res,
        "Role created successfully.",
        role,
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  async getAll(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const roles = await roleService.getAll(
        req.auth!.userId,
        req.auth!.businessId,
        res.locals.validated.query,
      );

      return responseHelper.success(
        res,
        "Roles retrieved successfully.",
        roles,
      );
    } catch (error) {
      next(error);
    }
  }

  async update(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const role = await roleService.update(
        req.auth!.userId,
        req.auth!.businessId,
        res.locals.validated.params.id,
        res.locals.validated.body,
      );

      return responseHelper.success(
        res,
        "Role updated successfully.",
        role,
      );
    } catch (error) {
      next(error);
    }
  }

  async deactivate(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const role = await roleService.deactivate(
        req.auth!.userId,
        req.auth!.businessId,
        res.locals.validated.params.id,
      );

      return responseHelper.success(
        res,
        "Role deactivated successfully.",
        role,
      );
    } catch (error) {
      next(error);
    }
  }
}

export default new RoleController();
