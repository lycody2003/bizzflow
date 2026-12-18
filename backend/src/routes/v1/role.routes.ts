import { Router } from "express";

import roleController from "@controllers/v1/role.controller";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";

import {
  createRoleSchema,
  getRolesSchema,
  roleIdParamSchema,
  updateRoleSchema,
} from "@validations/role.validation";

class RoleRoutes {
  public readonly router = Router();

  constructor() {
    this.initializeRoutes();
  }

  private initializeRoutes(): void {
    this.router.use(authMiddleware.authenticate);
    this.router.use(permissionMiddleware.requireOwner);

    this.router.get(
      "/",
      validateMiddleware.validate(getRolesSchema),
      roleController.getAll,
    );

    this.router.post(
      "/",
      csrfMiddleware.protect,
      validateMiddleware.validate(createRoleSchema),
      roleController.create,
    );

    this.router.patch(
      "/:id",
      csrfMiddleware.protect,
      validateMiddleware.validate(updateRoleSchema),
      roleController.update,
    );

    this.router.delete(
      "/:id",
      csrfMiddleware.protect,
      validateMiddleware.validate(roleIdParamSchema),
      roleController.deactivate,
    );
  }
}

export default new RoleRoutes().router;
