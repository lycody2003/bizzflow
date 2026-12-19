import { Router } from "express";

import superAdminAuthController from "@controllers/v1/superadmin-auth.controller";
import superAdminController from "@controllers/v1/superadmin.controller";
import superAdminPaymentConfigController from "@controllers/v1/superadmin-payment-config.controller";
import superAdminRegistrationController from "@controllers/v1/superadmin-registration.controller";
import superAdminAuthMiddleware from "@middlewares/superadmin-auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import rateLimitMiddleware from "@middlewares/rate-limit.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import {
  assignSuperAdminSubscriptionSchema,
  createSuperAdminPlanSchema,
  getSuperAdminBusinessesSchema,
  getSuperAdminPlansSchema,
  superAdminBusinessIdSchema,
  superAdminLoginSchema,
  saveSuperAdminPaymentConfigSchema,
  superAdminPaymentConfigQuerySchema,
  superAdminPaymentEnvironmentSchema,
  updateSuperAdminPlanSchema,
} from "@validations/superadmin.validation";
import {
  approveRegistrationSchema,
  rejectRegistrationSchema,
  superAdminRegistrationListSchema,
} from "@validations/registration.validation";

const router = Router();

router.post(
  "/auth/login",
  rateLimitMiddleware.superAdminLogin,
  csrfMiddleware.protect,
  validateMiddleware.validate(superAdminLoginSchema),
  superAdminAuthController.login,
);

router.post(
  "/auth/refresh",
  rateLimitMiddleware.superAdminRefresh,
  csrfMiddleware.protect,
  superAdminAuthController.refresh,
);

router.post(
  "/auth/logout",
  csrfMiddleware.protect,
  superAdminAuthController.logout,
);

router.get(
  "/auth/me",
  superAdminAuthMiddleware.authenticate,
  superAdminAuthController.me,
);

// Everything below requires a dedicated super-admin access token.
router.use(superAdminAuthMiddleware.authenticate);

router.get("/overview", superAdminController.getOverview);
router.get("/module-catalog", superAdminController.getModuleCatalog);

router.get(
  "/registration-requests",
  validateMiddleware.validate(superAdminRegistrationListSchema),
  superAdminRegistrationController.listRequests,
);

router.post(
  "/registration-requests/:registrationId/approve",
  csrfMiddleware.protect,
  validateMiddleware.validate(approveRegistrationSchema),
  superAdminRegistrationController.approveRequest,
);

router.post(
  "/registration-requests/:registrationId/reject",
  csrfMiddleware.protect,
  validateMiddleware.validate(rejectRegistrationSchema),
  superAdminRegistrationController.rejectRequest,
);

router.get(
  "/payment-config",
  validateMiddleware.validate(superAdminPaymentConfigQuerySchema),
  superAdminPaymentConfigController.getConfiguration,
);

router.put(
  "/payment-config",
  csrfMiddleware.protect,
  validateMiddleware.validate(saveSuperAdminPaymentConfigSchema),
  superAdminPaymentConfigController.saveConfiguration,
);

router.post(
  "/payment-config/activate",
  csrfMiddleware.protect,
  validateMiddleware.validate(superAdminPaymentEnvironmentSchema),
  superAdminPaymentConfigController.activateConfiguration,
);

router.post(
  "/payment-config/deactivate",
  csrfMiddleware.protect,
  validateMiddleware.validate(superAdminPaymentEnvironmentSchema),
  superAdminPaymentConfigController.deactivateConfiguration,
);

router.get(
  "/plans",
  validateMiddleware.validate(getSuperAdminPlansSchema),
  superAdminController.getPlans,
);

router.post(
  "/plans",
  csrfMiddleware.protect,
  validateMiddleware.validate(createSuperAdminPlanSchema),
  superAdminController.createPlan,
);

router.patch(
  "/plans/:id",
  csrfMiddleware.protect,
  validateMiddleware.validate(updateSuperAdminPlanSchema),
  superAdminController.updatePlan,
);

router.get(
  "/businesses",
  validateMiddleware.validate(getSuperAdminBusinessesSchema),
  superAdminController.getBusinesses,
);

router.put(
  "/businesses/:businessId/subscription",
  csrfMiddleware.protect,
  validateMiddleware.validate(assignSuperAdminSubscriptionSchema),
  superAdminController.assignSubscription,
);

router.get(
  "/businesses/:businessId",
  validateMiddleware.validate(superAdminBusinessIdSchema),
  superAdminController.getBusiness,
);

export default router;
