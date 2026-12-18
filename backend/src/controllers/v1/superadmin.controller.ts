import type { Request, Response, NextFunction } from "express";

import responseHelper from "@shared-helpers/response.helper";
import { SUBSCRIPTION_MODULE_CATALOG } from "../../shared/constants/subscription-modules";
import superAdminOverviewService from "@services/superadmin/superadmin-overview.service";
import superAdminPlanService from "@services/superadmin/superadmin-plan.service";
import superAdminBusinessService from "@services/superadmin/superadmin-business.service";

class SuperAdminController {
  getOverview = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Super admin overview retrieved successfully.",
        await superAdminOverviewService.getOverview(),
      );
    } catch (error) {
      next(error);
    }
  };

  getModuleCatalog = (_req: Request, res: Response): void => {
    responseHelper.success(
      res,
      "Subscription module catalog retrieved successfully.",
      SUBSCRIPTION_MODULE_CATALOG,
    );
  };

  getPlans = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Subscription plans retrieved successfully.",
        await superAdminPlanService.getAll(res.locals.validated.query),
      );
    } catch (error) {
      next(error);
    }
  };

  createPlan = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Subscription plan created successfully.",
        await superAdminPlanService.create(res.locals.validated.body),
        201,
      );
    } catch (error) {
      next(error);
    }
  };

  updatePlan = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Subscription plan updated successfully.",
        await superAdminPlanService.update(
          res.locals.validated.params.id,
          res.locals.validated.body,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  getBusinesses = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Businesses retrieved successfully.",
        await superAdminBusinessService.getAll(res.locals.validated.query),
      );
    } catch (error) {
      next(error);
    }
  };

  getBusiness = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Business retrieved successfully.",
        await superAdminBusinessService.getById(
          res.locals.validated.params.businessId,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  assignSubscription = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Business subscription updated successfully.",
        await superAdminBusinessService.assignSubscription(
          req.superAdmin!.id,
          res.locals.validated.params.businessId,
          res.locals.validated.body,
        ),
      );
    } catch (error) {
      next(error);
    }
  };
}

export default new SuperAdminController();
