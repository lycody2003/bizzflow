import type { Request, Response, NextFunction } from "express";

import responseHelper from "@shared-helpers/response.helper";
import registrationRequestService from "@services/registration/registration-request.service";

class SuperAdminRegistrationController {
  listRequests = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      responseHelper.success(
        res,
        "Registration requests retrieved successfully.",
        await registrationRequestService.listForSuperAdmin(
          res.locals.validated.query,
        ),
      );
    } catch (error) {
      next(error);
    }
  };

  approveRequest = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await registrationRequestService.approveBySuperAdmin(
        res.locals.validated.params.registrationId,
        req.superAdmin!.id,
        res.locals.validated.body.roleId,
      );

      responseHelper.success(
        res,
        result.emailSent
          ? "Registration approved. The applicant has been notified by email."
          : "Registration approved. The approval email could not be sent.",
        result,
      );
    } catch (error) {
      next(error);
    }
  };

  rejectRequest = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await registrationRequestService.rejectBySuperAdmin(
        res.locals.validated.params.registrationId,
        req.superAdmin!.id,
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

export default new SuperAdminRegistrationController();
