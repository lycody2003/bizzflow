import { Router } from "express";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import salesController from "@controllers/v1/sales.controller";
import salesValidation from "@validations/sales.validation";
const router=Router();
router.use(authMiddleware.authenticate);
router.get("/",permissionMiddleware.requirePermission("sales.view"),validateMiddleware.validate(salesValidation.list),salesController.list);
router.post("/",csrfMiddleware.protect,permissionMiddleware.requirePermission("sales.create"),validateMiddleware.validate(salesValidation.createDraft),salesController.create);
router.get("/:id/invoice.pdf",permissionMiddleware.requirePermission("sales.view"),validateMiddleware.validate(salesValidation.id),salesController.invoicePdf);
router.get("/:id",permissionMiddleware.requirePermission("sales.view"),validateMiddleware.validate(salesValidation.id),salesController.get);
router.patch("/:id",csrfMiddleware.protect,permissionMiddleware.requirePermission("sales.update"),validateMiddleware.validate(salesValidation.updateDraft),salesController.update);
router.delete("/:id",csrfMiddleware.protect,permissionMiddleware.requirePermission("sales.update"),validateMiddleware.validate(salesValidation.id),salesController.remove);
router.post(
  "/:id/complete",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("sales.update"),
  validateMiddleware.validate(salesValidation.complete),
  salesController.complete,
);
router.post(
  "/:id/payments/payway",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("sales.update"),
  validateMiddleware.validate(salesValidation.paywayInitiate),
  salesController.initiatePayWayPayment,
);
router.post(
  "/:id/payments/payway/verify",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("sales.update"),
  validateMiddleware.validate(salesValidation.paywayVerify),
  salesController.verifyPayWayPayment,
);
router.post(
  "/:id/payments/payway/cancel",
  csrfMiddleware.protect,
  permissionMiddleware.requirePermission("sales.update"),
  validateMiddleware.validate(salesValidation.paywayVerify),
  salesController.cancelPayWayPayment,
);
router.post("/:id/payments",csrfMiddleware.protect,permissionMiddleware.requirePermission("sales.update"),validateMiddleware.validate(salesValidation.payment),salesController.payment);
router.post("/:id/cancel",csrfMiddleware.protect,permissionMiddleware.requirePermission("sales.cancel"),validateMiddleware.validate(salesValidation.cancel),salesController.cancel);
router.post("/:id/refunds",csrfMiddleware.protect,permissionMiddleware.requirePermission("sales.cancel"),validateMiddleware.validate(salesValidation.refund),salesController.refund);
export default router;
