import type { Request, Response, NextFunction } from "express";

import responseHelper from "@shared-helpers/response.helper";
import platformPaymentConfigService from "@services/payments/platform-payment-config.service";

class SuperAdminPaymentConfigController {
  getConfiguration = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const configuration =
        await platformPaymentConfigService.getConfiguration(
          res.locals.validated.query.environment,
        );

      responseHelper.success(
        res,
        "Platform payment configuration retrieved successfully.",
        configuration,
      );
    } catch (error) {
      next(error);
    }
  };

  saveConfiguration = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Platform PayWay credentials saved. Verify and activate them to start receiving subscription payments.",
        await platformPaymentConfigService.saveCredentials(
          res.locals.validated.body,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  activateConfiguration = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Platform PayWay credentials verified. Subscription payments are now active.",
        await platformPaymentConfigService.activateConfiguration(
          res.locals.validated.body.environment,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  deactivateConfiguration = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Platform PayWay subscription payments have been disabled.",
        await platformPaymentConfigService.deactivateConfiguration(
          res.locals.validated.body.environment,
        ),
      );
    } catch (error) {
      next(error);
    }
  };
}

export default new SuperAdminPaymentConfigController();
