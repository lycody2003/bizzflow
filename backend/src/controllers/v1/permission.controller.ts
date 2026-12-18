import type { Request, Response } from "express";

import { PERMISSION_CATALOG } from "../../shared/constants/permission-catalog";
import responseHelper from "@shared-helpers/response.helper";

class PermissionController {
  getCatalog(_req: Request, res: Response) {
    return responseHelper.success(
      res,
      "Permission catalog retrieved successfully.",
      PERMISSION_CATALOG,
    );
  }
}

export default new PermissionController();
