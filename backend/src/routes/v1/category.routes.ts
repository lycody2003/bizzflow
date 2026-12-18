import { Router } from "express";

import categoryController from "@controllers/v1/category.controller";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import categoryValidation from "@validations/category.validation";

class CategoryRoutes {
  public readonly router = Router();

  private readonly categoryReadPermissions = [
    "categories.view",
    "products.view",
    "products.create",
    "products.update",
    "sales.view",
    "sales.create",
    "sales.update",
    "purchases.view",
    "purchases.create",
    "purchases.update",
  ];

  constructor() {
    this.initializeRoutes();
  }

  private initializeRoutes(): void {
    this.router.use(authMiddleware.authenticate);

    this.router.get(
      "/",
      permissionMiddleware.requireAnyPermission(this.categoryReadPermissions),
      validateMiddleware.validate(categoryValidation.getAll),
      categoryController.getAll,
    );

    this.router.post(
      "/",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("categories.create"),
      validateMiddleware.validate(categoryValidation.create),
      categoryController.create,
    );

    this.router.patch(
      "/:id",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("categories.update"),
      validateMiddleware.validate(categoryValidation.update),
      categoryController.update,
    );

    this.router.delete(
      "/:id",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("categories.deactivate"),
      validateMiddleware.validate(categoryValidation.getById),
      categoryController.deactivate,
    );
  }
}

export default new CategoryRoutes().router;
