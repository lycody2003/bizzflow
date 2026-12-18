import type { Request, Response, NextFunction } from "express";

import businessService from "@services/business/business.service";
import businessPaymentConfigService from "@services/payments/business-payment-config.service";
import responseHelper from "@shared-helpers/response.helper";

class BusinessController {
  getMyBusiness = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const business = await businessService.getMyBusiness(
        req.auth!.userId,
        req.auth!.businessId,
      );

      responseHelper.success(
        res,
        "Business retrieved successfully",
        business,
      );
    } catch (error) {
      next(error);
    }
  };

  updateMyBusiness = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const business = await businessService.updateMyBusiness(
        req.auth!.userId,
        req.auth!.businessId,
        res.locals.validated.body,
      );

      responseHelper.success(
        res,
        "Business updated successfully",
        business,
      );
    } catch (error) {
      next(error);
    }
  };

  getMyPaymentConfig = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { environment } = res.locals.validated.query;

      const configuration =
        await businessPaymentConfigService.getConfiguration(
          req.auth!.userId,
          req.auth!.businessId,
          environment,
        );

      responseHelper.success(
        res,
        "PayWay configuration retrieved successfully",
        configuration,
      );
    } catch (error) {
      next(error);
    }
  };

  getMyPaymentConfigStatus = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const availability =
        await businessPaymentConfigService.getPaymentAvailability(
          req.auth!.userId,
          req.auth!.businessId,
        );

      responseHelper.success(
        res,
        "PayWay payment availability retrieved successfully",
        availability,
      );
    } catch (error) {
      next(error);
    }
  };

  saveMyPaymentConfig = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const configuration =
        await businessPaymentConfigService.saveCredentials(
          req.auth!.userId,
          req.auth!.businessId,
          res.locals.validated.body,
        );

      responseHelper.success(
        res,
        "PayWay credentials saved successfully. Verify and activate them before accepting payments.",
        configuration,
      );
    } catch (error) {
      next(error);
    }
  };

  activateMyPaymentConfig = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { environment } = res.locals.validated.body;

      const configuration =
        await businessPaymentConfigService.activateConfiguration(
          req.auth!.userId,
          req.auth!.businessId,
          environment,
        );

      responseHelper.success(
        res,
        "PayWay credentials verified and configuration activated successfully",
        configuration,
      );
    } catch (error) {
      next(error);
    }
  };

  deactivateMyPaymentConfig = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { environment } = res.locals.validated.body;

      const configuration =
        await businessPaymentConfigService.deactivateConfiguration(
          req.auth!.userId,
          req.auth!.businessId,
          environment,
        );

      responseHelper.success(
        res,
        "PayWay configuration deactivated successfully",
        configuration,
      );
    } catch (error) {
      next(error);
    }
  };


}

export default new BusinessController();
