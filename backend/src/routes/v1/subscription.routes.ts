import { Router } from "express";

import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import subscriptionController from "@controllers/v1/subscription.controller";
import {
  subscriptionCheckoutSchema,
  subscriptionPaymentActionSchema,
} from "@validations/subscription-billing.validation";

const router = Router();

router.use(authMiddleware.authenticate);
router.use(permissionMiddleware.requireOwner);

router.get("/", subscriptionController.getOverview);

router.post(
  "/checkout",
  csrfMiddleware.protect,
  validateMiddleware.validate(subscriptionCheckoutSchema),
  subscriptionController.checkout,
);

router.post(
  "/payments/:paymentId/verify",
  csrfMiddleware.protect,
  validateMiddleware.validate(subscriptionPaymentActionSchema),
  subscriptionController.verifyPayment,
);

router.post(
  "/payments/:paymentId/cancel",
  csrfMiddleware.protect,
  validateMiddleware.validate(subscriptionPaymentActionSchema),
  subscriptionController.cancelPayment,
);

export default router;
