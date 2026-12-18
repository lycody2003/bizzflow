import { Router } from "express";

import productController from "@controllers/v1/product.controller";
import productVariantController from "@controllers/v1/product-variant.controller";
import productVariantValidation from "@validations/product-variant.validation";
import productImageController from "@controllers/v1/product-image.controller";
import productImageUploadMiddleware from "@middlewares/product-image-upload.middleware";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import productValidation from "@validations/product.validation";

class ProductRoutes {
  public readonly router = Router();

  private readonly catalogReadPermissions = [
    "products.view",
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

    this.router.post(
      "/",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.create"),
      validateMiddleware.validate(productValidation.create),
      productController.create,
    );

    this.router.post(
      "/:id/variants/bulk",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.create"),
      validateMiddleware.validate(productVariantValidation.bulkCreate),
      productVariantController.bulkCreate,
    );

    this.router.post(
      "/:id/variants",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.create"),
      validateMiddleware.validate(productVariantValidation.create),
      productVariantController.create,
    );

    this.router.get(
      "/:id/variants",
      permissionMiddleware.requireAnyPermission(this.catalogReadPermissions),
      validateMiddleware.validate(productVariantValidation.getAll),
      productVariantController.getAll,
    );

    this.router.get(
      "/:id/variants/:variantId",
      permissionMiddleware.requireAnyPermission(this.catalogReadPermissions),
      validateMiddleware.validate(productVariantValidation.getById),
      productVariantController.getById,
    );

    this.router.patch(
      "/:id/variants/:variantId",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.update"),
      validateMiddleware.validate(productVariantValidation.update),
      productVariantController.update,
    );

    this.router.delete(
      "/:id/variants/:variantId",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.deactivate"),
      validateMiddleware.validate(productVariantValidation.getById),
      productVariantController.remove,
    );

    this.router.get(
      "/",
      permissionMiddleware.requireAnyPermission(this.catalogReadPermissions),
      validateMiddleware.validate(productValidation.getAll),
      productController.getAll,
    );

    this.router.get(
      "/:id",
      permissionMiddleware.requirePermission("products.view"),
      validateMiddleware.validate(productValidation.getById),
      productController.getById,
    );

    this.router.patch(
      "/:id",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.update"),
      validateMiddleware.validate(productValidation.update),
      productController.update,
    );

    this.router.put(
      "/:id/image",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.update"),
      productImageUploadMiddleware.upload,
      validateMiddleware.validate(productValidation.getById),
      productImageController.upload,
    );

    this.router.delete(
      "/:id/image",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.update"),
      validateMiddleware.validate(productValidation.getById),
      productImageController.remove,
    );

    this.router.delete(
      "/:id",
      csrfMiddleware.protect,
      permissionMiddleware.requirePermission("products.deactivate"),
      validateMiddleware.validate(productValidation.getById),
      productController.remove,
    );
  }
}

export default new ProductRoutes().router;
