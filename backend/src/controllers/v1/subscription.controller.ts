import type { Request, Response, NextFunction } from "express";

import responseHelper from "@shared-helpers/response.helper";
import subscriptionBillingService from "@services/subscription/subscription-billing.service";

class SubscriptionController {
  getOverview = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Subscription overview retrieved successfully.",
        await subscriptionBillingService.getOverview(req.auth!.businessId),
      );
    } catch (error) {
      next(error);
    }
  };

  checkout = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "KHQR subscription payment created.",
        await subscriptionBillingService.checkout(
          req.auth!.businessId,
          req.auth!.userId,
          res.locals.validated.body,
        ),
        201,
      );
    } catch (error) {
      next(error);
    }
  };

  verifyPayment = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Subscription payment verification processed.",
        await subscriptionBillingService.verifyPayment(
          req.auth!.businessId,
          res.locals.validated.params.paymentId,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  cancelPayment = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Subscription payment cancelled.",
        await subscriptionBillingService.cancelPayment(
          req.auth!.businessId,
          res.locals.validated.params.paymentId,
        ),
      );
    } catch (error) {
      next(error);
    }
  };
}

export default new SubscriptionController();
