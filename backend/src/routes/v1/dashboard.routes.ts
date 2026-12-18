import { Router } from "express";

import dashboardController from "@controllers/v1/dashboard.controller";
import authMiddleware from "@middlewares/auth.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import dashboardValidation from "@validations/dashboard.validation";

class DashboardRoutes {
  public readonly router = Router();

  constructor() {
    this.initializeRoutes();
  }

  private initializeRoutes(): void {
    this.router.use(authMiddleware.authenticate);

    this.router.get(
      "/overview",
      permissionMiddleware.requirePermission("dashboard.view"),
      validateMiddleware.validate(dashboardValidation.getOverview),
      dashboardController.getOverview,
    );
  }
}

export default new DashboardRoutes().router;
