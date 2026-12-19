import { Router } from "express";

import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import registrationController from "@controllers/v1/registration.controller";
import {
  approveRegistrationSchema,
  ownerRegistrationListSchema,
  rejectRegistrationSchema,
} from "@validations/registration.validation";

const router = Router();

router.use(authMiddleware.authenticate);
router.use(permissionMiddleware.requireOwner);

router.get(
  "/",
  validateMiddleware.validate(ownerRegistrationListSchema),
  registrationController.listOwnerRequests,
);

router.post(
  "/:registrationId/approve",
  csrfMiddleware.protect,
  validateMiddleware.validate(approveRegistrationSchema),
  registrationController.approveOwnerRequest,
);

router.post(
  "/:registrationId/reject",
  csrfMiddleware.protect,
  validateMiddleware.validate(rejectRegistrationSchema),
  registrationController.rejectOwnerRequest,
);

export default router;
