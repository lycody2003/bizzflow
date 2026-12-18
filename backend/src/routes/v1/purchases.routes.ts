import { Router } from "express";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import purchasesController from "@controllers/v1/purchases.controller";
import purchasesValidation from "@validations/purchases.validation";

const router = Router();

router.use(authMiddleware.authenticate);

router.get(
  "/",
  permissionMiddleware.requirePermission("purchases.view"),
  validateMiddleware.validate(purchasesValidation.list),
  purchasesController.list,
);
router.post(
  "/",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("purchases.create"),
  validateMiddleware.validate(purchasesValidation.createDraft),
  purchasesController.create,
);
router.get(
  "/:id",
  permissionMiddleware.requirePermission("purchases.view"),
  validateMiddleware.validate(purchasesValidation.id),
  purchasesController.get,
);
router.patch(
  "/:id",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("purchases.update"),
  validateMiddleware.validate(purchasesValidation.updateDraft),
  purchasesController.update,
);
router.delete(
  "/:id",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("purchases.update"),
  validateMiddleware.validate(purchasesValidation.id),
  purchasesController.remove,
);
router.post(
  "/:id/complete",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("purchases.receive"),
  validateMiddleware.validate(purchasesValidation.complete),
  purchasesController.complete,
);
router.post(
  "/:id/payments",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("purchases.update"),
  validateMiddleware.validate(purchasesValidation.payment),
  purchasesController.payment,
);
router.post(
  "/:id/cancel",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("purchases.cancel"),
  validateMiddleware.validate(purchasesValidation.cancel),
  purchasesController.cancel,
);

export default router;
