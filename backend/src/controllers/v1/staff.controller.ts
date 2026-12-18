import type { Request, Response, NextFunction } from "express";
import staffService from "@services/staff/staff.service";
import responseHelper from "@shared-helpers/response.helper";

class StaffController {
  async getAll(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Staff retrieved.",
        await staffService.getAll(
          req.auth!.userId,
          req.auth!.businessId,
          res.locals.validated.query,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async get(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Staff member retrieved.",
        await staffService.getById(
          req.auth!.userId,
          req.auth!.businessId,
          res.locals.validated.params.id,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Staff account created successfully.",
        await staffService.create(
          req.auth!.userId,
          req.auth!.businessId,
          res.locals.validated.body,
        ),
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Staff account updated successfully.",
        await staffService.update(
          req.auth!.userId,
          req.auth!.businessId,
          res.locals.validated.params.id,
          res.locals.validated.body,
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async deactivate(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Staff account deactivated.",
        await staffService.setStatus(
          req.auth!.userId,
          req.auth!.businessId,
          res.locals.validated.params.id,
          "inactive",
        ),
      );
    } catch (error) {
      next(error);
    }
  }

  async activate(req: Request, res: Response, next: NextFunction) {
    try {
      return responseHelper.success(
        res,
        "Staff account activated.",
        await staffService.setStatus(
          req.auth!.userId,
          req.auth!.businessId,
          res.locals.validated.params.id,
          "active",
        ),
      );
    } catch (error) {
      next(error);
    }
  }
}

export default new StaffController();
