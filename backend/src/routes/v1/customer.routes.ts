import { Router } from "express";

import customerController from "@controllers/v1/customer.controller";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import customerValidation from "@validations/customer.validation";

class CustomerRoutes {
  public readonly router = Router();

  private readonly customerReadPermissions = [
    "customers.view",
    "sales.view",
    "sales.create",
    "sales.update",
  ];

  constructor() {
    this.initializeRoutes();
  }

  private initializeRoutes(): void {
    this.router.use(authMiddleware.authenticate);

    this.router.get(
      "/",
      permissionMiddleware.requireAnyPermission(this.customerReadPermissions),
      validateMiddleware.validate(customerValidation.getAll),
      customerController.getAll,
    );

    this.router.get(
      "/:id",
      permissionMiddleware.requireAnyPermission(this.customerReadPermissions),
      validateMiddleware.validate(customerValidation.getById),
      customerController.getById,
    );

    this.router.post(
      "/",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("customers.create"),
      validateMiddleware.validate(customerValidation.create),
      customerController.create,
    );

    this.router.patch(
      "/:id",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("customers.update"),
      validateMiddleware.validate(customerValidation.update),
      customerController.update,
    );

    this.router.delete(
      "/:id",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("customers.deactivate"),
      validateMiddleware.validate(customerValidation.getById),
      customerController.deactivate,
    );

    this.router.patch(
      "/:id/activate",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("customers.update"),
      validateMiddleware.validate(customerValidation.getById),
      customerController.activate,
    );
  }
}

export default new CustomerRoutes().router;
