import { Router } from "express";
import authMiddleware from "@middlewares/auth.middleware";
import csrfMiddleware from "@middlewares/csrf.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import staffController from "@controllers/v1/staff.controller";
import {
  createStaffSchema,
  getStaffSchema,
  staffIdParamSchema,
  updateStaffSchema,
} from "@validations/staff.validation";

const router = Router();

router.use(authMiddleware.authenticate);
router.use(permissionMiddleware.requireOwner);

router.get(
  "/",
  validateMiddleware.validate(getStaffSchema),
  staffController.getAll,
);

router.post(
  "/",
  csrfMiddleware.protect,
  validateMiddleware.validate(createStaffSchema),
  staffController.create,
);

router.get(
  "/:id",
  validateMiddleware.validate(staffIdParamSchema),
  staffController.get,
);

router.patch(
  "/:id",
  csrfMiddleware.protect,
  validateMiddleware.validate(updateStaffSchema),
  staffController.update,
);

router.delete(
  "/:id",
  csrfMiddleware.protect,
  validateMiddleware.validate(staffIdParamSchema),
  staffController.deactivate,
);

router.post(
  "/:id/activate",
  csrfMiddleware.protect,
  validateMiddleware.validate(staffIdParamSchema),
  staffController.activate,
);

export default router;
