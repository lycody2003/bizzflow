import type { Request, Response, NextFunction } from "express";

import responseHelper from "@shared-helpers/response.helper";
import registrationRequestService from "@services/registration/registration-request.service";

class RegistrationController {
  getBusinessRegistrationInfo = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Registration details retrieved successfully.",
        await registrationRequestService.getBusinessRegistrationInfo(
          res.locals.validated.params.businessId,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  requestRegistrationOtp = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "A verification code has been sent to your email.",
        await registrationRequestService.startRegistration(
          res.locals.validated.body,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  verifyRegistrationOtp = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await registrationRequestService.verifyRegistrationOtp(
        res.locals.validated.body,
      );

      const { message, ...data } = result;

      responseHelper.success(res, message, data);
    } catch (error) {
      next(error);
    }
  };

  listOwnerRequests = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Registration requests retrieved successfully.",
        await registrationRequestService.listForOwner(
          req.auth!.businessId,
          res.locals.validated.query,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  approveOwnerRequest = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await registrationRequestService.approveByOwner(
        req.auth!.userId,
        req.auth!.businessId,
        res.locals.validated.params.registrationId,
        res.locals.validated.body.roleId,
      );

      responseHelper.success(
        res,
        result.emailSent
          ? "Registration approved. The new staff member has been notified by email."
          : "Registration approved. The approval email could not be sent.",
        result,
      );
    } catch (error) {
      next(error);
    }
  };

  rejectOwnerRequest = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await registrationRequestService.rejectByOwner(
        req.auth!.userId,
        req.auth!.businessId,
        res.locals.validated.params.registrationId,
        res.locals.validated.body.reason,
      );

      responseHelper.success(
        res,
        "Registration request rejected.",
        result,
      );
    } catch (error) {
      next(error);
    }
  };
}

export default new RegistrationController();
