import { Router } from "express";

import permissionController from "@controllers/v1/permission.controller";
import authMiddleware from "@middlewares/auth.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";

class PermissionRoutes {
  public readonly router = Router();

  constructor() {
    this.initializeRoutes();
  }

  private initializeRoutes(): void {
    this.router.use(authMiddleware.authenticate);
    this.router.use(permissionMiddleware.requireOwner);

    this.router.get("/", permissionController.getCatalog);
  }
}

export default new PermissionRoutes().router;
