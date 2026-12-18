import { Router } from "express";
import authMiddleware from "@middlewares/auth.middleware";
import permissionMiddleware from "@middlewares/permission.middleware";
import validateMiddleware from "@middlewares/validate.middleware";
import reportsController from "@controllers/v1/reports.controller";
import reportsValidation from "@validations/reports.validation";

const router = Router();

router.use(authMiddleware.authenticate);

router.get(
  "/",
  permissionMiddleware.requirePermission("reports.view"),
  validateMiddleware.validate(reportsValidation.getReport),
  reportsController.get,
);

export default router;
