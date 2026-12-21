import mongoose from "mongoose";

import configEnv from "@configs/env";
import SuperAdmin from "@models/super-admin.model";
import SuperAdminRefreshToken from "@models/super-admin-refresh-token.model";
import AppError from "@shared-errors/app.error";
import passwordService from "@services/auth/password.service";
import tokenService from "@services/auth/token.service";

interface SuperAdminLoginInput {
  email: string;
  password: string;
}

interface SuperAdminAuthResult {
  user: Record<string, unknown>;
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: string;
}

class SuperAdminAuthService {
  private toProfile(admin: any): Record<string, unknown> {
    return {
      id: String(admin._id),
      firstName: admin.firstName,
      lastName: admin.lastName,
      email: admin.email,
      status: admin.status,
      lastLoginAt: admin.lastLoginAt ?? null,
      createdAt: admin.createdAt,
      updatedAt: admin.updatedAt,
    };
  }

  async login(input: SuperAdminLoginInput): Promise<SuperAdminAuthResult> {
    const email = input.email.trim().toLowerCase();

    const admin = await SuperAdmin.findOne({ email }).select("+passwordHash");

    if (!admin) {
      await passwordService.performDummyPasswordCheck(input.password);
      throw new AppError("Invalid email or password", 401);
    }

    const passwordValid = await passwordService.comparePassword(
      input.password,
      admin.passwordHash,
    );

    if (!passwordValid || admin.status !== "active") {
      throw new AppError("Invalid email or password", 401);
    }

    const refreshToken = tokenService.generateRefreshToken();

    await SuperAdminRefreshToken.create({
      adminId: admin._id,
      tokenHash: refreshToken.tokenHash,
      expiresAt: refreshToken.expiresAt,
      tokenVersion: admin.tokenVersion ?? 0,
    });

    admin.lastLoginAt = new Date();
    await admin.save();

    return {
      user: this.toProfile(admin),
      accessToken: tokenService.generateSuperAdminAccessToken({
        userId: admin._id.toString(),
        email: admin.email,
        tokenVersion: admin.tokenVersion ?? 0,
      }),
      refreshToken: refreshToken.token,
      tokenType: "Bearer",
      expiresIn: configEnv.JWT_ACCESS_EXPIRES_IN,
    };
  }

  async refresh(refreshToken: string): Promise<SuperAdminAuthResult> {
    if (!refreshToken) {
      throw new AppError("Refresh token is required", 401);
    }

    const oldTokenHash = tokenService.hashToken(refreshToken);
    const session = await mongoose.startSession();

    let result: SuperAdminAuthResult | null = null;
    let reuseDetected = false;

    try {
      await session.withTransaction(async () => {
        const storedToken = await SuperAdminRefreshToken.findOne({
          tokenHash: oldTokenHash,
        })
          .select("+tokenHash +replacedByTokenHash")
          .session(session);

        if (!storedToken) {
          throw new AppError("Invalid or expired refresh token", 401);
        }

        if (storedToken.revokedAt) {
          if (storedToken.replacedByTokenHash) {
            await SuperAdminRefreshToken.updateMany(
              {
                adminId: storedToken.adminId,
                revokedAt: null,
              },
              { $set: { revokedAt: new Date() } },
              { session },
            );

            reuseDetected = true;
            return;
          }

          throw new AppError("Invalid or expired refresh token", 401);
        }

        if (storedToken.expiresAt.getTime() <= Date.now()) {
          throw new AppError("Invalid or expired refresh token", 401);
        }

        const admin = await SuperAdmin.findById(storedToken.adminId).session(
          session,
        );

        if (!admin || admin.status !== "active") {
          throw new AppError("Invalid or expired refresh token", 401);
        }

        if ((storedToken.tokenVersion ?? 0) !== (admin.tokenVersion ?? 0)) {
          throw new AppError("Invalid or expired refresh token", 401);
        }

        const newRefreshToken = tokenService.generateRefreshToken();

        storedToken.revokedAt = new Date();
        storedToken.replacedByTokenHash = newRefreshToken.tokenHash;
        await storedToken.save({ session });

        await SuperAdminRefreshToken.create(
          [
            {
              adminId: admin._id,
              tokenHash: newRefreshToken.tokenHash,
              expiresAt: newRefreshToken.expiresAt,
              tokenVersion: admin.tokenVersion ?? 0,
            },
          ],
          { session },
        );

        result = {
          user: this.toProfile(admin),
          accessToken: tokenService.generateSuperAdminAccessToken({
            userId: admin._id.toString(),
            email: admin.email,
            tokenVersion: admin.tokenVersion ?? 0,
          }),
          refreshToken: newRefreshToken.token,
          tokenType: "Bearer",
          expiresIn: configEnv.JWT_ACCESS_EXPIRES_IN,
        };
      });

      if (reuseDetected) {
        throw new AppError(
          "Refresh token reuse detected. Please login again.",
          401,
        );
      }

      if (!result) {
        throw new AppError("Token refresh failed", 401);
      }

      return result;
    } finally {
      await session.endSession();
    }
  }

  async logout(refreshToken: string): Promise<void> {
    if (!refreshToken) return;

    const tokenHash = tokenService.hashToken(refreshToken);

    await SuperAdminRefreshToken.updateOne(
      { tokenHash, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
  }

  async getCurrentAdmin(adminId: string): Promise<Record<string, unknown>> {
    if (!mongoose.isValidObjectId(adminId)) {
      throw new AppError("Super admin not found", 404);
    }

    const admin: any = await SuperAdmin.findById(adminId).lean();

    if (!admin || admin.status !== "active") {
      throw new AppError("Super admin not found", 404);
    }

    return this.toProfile(admin);
  }
}

export default new SuperAdminAuthService();
