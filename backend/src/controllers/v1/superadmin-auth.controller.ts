import type { Request, Response, NextFunction } from "express";

import configEnv from "@configs/env";
import cookieConfig from "@configs/cookie";
import responseHelper from "@shared-helpers/response.helper";
import AppError from "@shared-errors/app.error";
import superAdminAuthService from "@services/superadmin/superadmin-auth.service";

const COOKIE_NAME = "superAdminRefreshToken";

class SuperAdminAuthController {
  private readonly maxAge = configEnv.JWT_REFRESH_EXPIRES_IN_MS;

  private setRefreshCookie(res: Response, token: string): void {
    res.cookie(COOKIE_NAME, token, {
      ...cookieConfig.superAdminRefreshToken,
      maxAge: this.maxAge,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(COOKIE_NAME, cookieConfig.superAdminRefreshToken);
  }

  login = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await superAdminAuthService.login(
        res.locals.validated.body,
      );

      this.setRefreshCookie(res, result.refreshToken);

      const { refreshToken, ...responseData } = result;
      responseHelper.success(res, "Super admin login successful.", responseData);
    } catch (error) {
      next(error);
    }
  };

  refresh = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const refreshToken = req.cookies?.[COOKIE_NAME];

      if (!refreshToken) {
        this.clearRefreshCookie(res);
        throw new AppError("Refresh token is required", 401);
      }

      const result = await superAdminAuthService.refresh(refreshToken);

      this.setRefreshCookie(res, result.refreshToken);

      const { refreshToken: newRefreshToken, ...responseData } = result;
      responseHelper.success(res, "Token refreshed successfully.", responseData);
    } catch (error) {
      next(error);
    }
  };

  logout = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const refreshToken = req.cookies?.[COOKIE_NAME];

      if (refreshToken) {
        await superAdminAuthService.logout(refreshToken);
      }

      this.clearRefreshCookie(res);
      responseHelper.success(res, "Super admin logout successful.");
    } catch (error) {
      next(error);
    }
  };

  me = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const admin = await superAdminAuthService.getCurrentAdmin(
        req.superAdmin!.id,
      );

      responseHelper.success(res, "Super admin retrieved successfully.", admin);
    } catch (error) {
      next(error);
    }
  };
}

export default new SuperAdminAuthController();
