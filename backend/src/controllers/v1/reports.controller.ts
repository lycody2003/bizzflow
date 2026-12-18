import type { Request, Response, NextFunction } from "express";
import reportsService from "@services/reports/reports.service";
import responseHelper from "@shared-helpers/response.helper";

class ReportsController {
  async get(req: Request, res: Response, next: NextFunction) {
    try {
      const report = await reportsService.getReport(
        req.auth!.businessId,
        res.locals.validated.query,
      );

      return responseHelper.success(res, "Report retrieved.", report);
    } catch (error) {
      next(error);
    }
  }
}

export default new ReportsController();
