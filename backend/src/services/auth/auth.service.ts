import mongoose from "mongoose";

import configEnv from "@configs/env";
import User from "@models/user.model";
import RefreshToken from "@models/refresh-token.model";
import RegistrationRequest from "@models/registration-request.model";
import AppError from "@shared-errors/app.error";

import passwordService from "@services/auth/password.service";
import tokenService from "@services/auth/token.service";
import accessControlService from "@services/auth/access-control.service";

interface LoginInput {
  email: string;
  password: string;
}

interface AuthResult {
  user: Record<string, unknown>;
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: string;
}

class AuthService {
  private async getRegistrationLoginMessage(
    email: string,
    password: string,
  ): Promise<string | null> {
    const request: any = await RegistrationRequest.findOne({
      email,
      status: { $in: ["pending_email", "pending_approval", "rejected"] },
    })
      .sort({ createdAt: -1 })
      .select("+passwordHash");

    if (!request) {
      await passwordService.performDummyPasswordCheck(password);
      return null;
    }

    const passwordMatches = await passwordService.comparePassword(
      password,
      request.passwordHash,
    );

    if (!passwordMatches) return null;

    if (request.status === "pending_email") {
      return "Please verify your email with the OTP code before signing in.";
    }

    if (request.status === "pending_approval") {
      return "Your registration is still awaiting approval. We will email you when it is reviewed.";
    }

    return "Your registration request was not approved. Please submit a new request or contact BizzFlow support.";
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();

    const user = await User.findOne({ email }).select("+passwordHash");

    if (!user) {
      const registrationMessage = await this.getRegistrationLoginMessage(
        email,
        input.password,
      );

      if (registrationMessage) {
        throw new AppError(registrationMessage, 403);
      }

      throw new AppError("Invalid email or password", 401);
    }

    const isPasswordValid = await passwordService.comparePassword(
      input.password,
      user.passwordHash,
    );

    if (!isPasswordValid || user.status !== "active") {
      throw new AppError("Invalid email or password", 401);
    }

    if (!user.businessId) {
      throw new AppError("User business is not available", 403);
    }

    // Staff cannot sign in when their business or assigned role is inactive.
    await accessControlService.resolveAccess(user);

    const refreshTokenData = tokenService.generateRefreshToken();

    await RefreshToken.create({
      userId: user._id,
      tokenHash: refreshTokenData.tokenHash,
      expiresAt: refreshTokenData.expiresAt,
      tokenVersion: user.tokenVersion ?? 0,
    });

    user.lastLoginAt = new Date();
    await user.save();

    return {
      user: user.toJSON() as Record<string, unknown>,
      accessToken: tokenService.generateAccessToken({
        userId: user._id.toString(),
        email: user.email,
        tokenVersion: user.tokenVersion ?? 0,
      }),
      refreshToken: refreshTokenData.token,
      tokenType: "Bearer",
      expiresIn: configEnv.JWT_ACCESS_EXPIRES_IN,
    };
  }

  async refresh(refreshToken: string): Promise<AuthResult> {
    if (!refreshToken) {
      throw new AppError("Refresh token is required", 401);
    }

    const oldTokenHash = tokenService.hashToken(refreshToken);
    const session = await mongoose.startSession();

    let result: AuthResult | null = null;
    let reuseDetected = false;

    try {
      await session.withTransaction(async () => {
        const storedToken = await RefreshToken.findOne({
          tokenHash: oldTokenHash,
        })
          .select("+tokenHash +replacedByTokenHash")
          .session(session);

        if (!storedToken) {
          throw new AppError("Invalid or expired refresh token", 401);
        }

        if (storedToken.revokedAt) {
          if (storedToken.replacedByTokenHash) {
            await RefreshToken.updateMany(
              {
                userId: storedToken.userId,
                revokedAt: null,
              },
              {
                $set: {
                  revokedAt: new Date(),
                },
              },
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

        const user = await User.findById(storedToken.userId).session(session);

        if (!user || user.status !== "active" || !user.businessId) {
          throw new AppError("Invalid or expired refresh token", 401);
        }

        if ((storedToken.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
          throw new AppError("Invalid or expired refresh token", 401);
        }

        const newRefreshToken = tokenService.generateRefreshToken();

        storedToken.revokedAt = new Date();
        storedToken.replacedByTokenHash = newRefreshToken.tokenHash;

        await storedToken.save({ session });

        await RefreshToken.create(
          [
            {
              userId: user._id,
              tokenHash: newRefreshToken.tokenHash,
              expiresAt: newRefreshToken.expiresAt,
              tokenVersion: user.tokenVersion ?? 0,
            },
          ],
          { session },
        );

        result = {
          user: user.toJSON() as Record<string, unknown>,
          accessToken: tokenService.generateAccessToken({
            userId: user._id.toString(),
            email: user.email,
            tokenVersion: user.tokenVersion ?? 0,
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
    if (!refreshToken) {
      return;
    }

    const tokenHash = tokenService.hashToken(refreshToken);

    await RefreshToken.updateOne(
      {
        tokenHash,
        revokedAt: null,
      },
      {
        $set: {
          revokedAt: new Date(),
        },
      },
    );
  }

  async getCurrentUser(
    userId: string,
  ): Promise<Record<string, unknown>> {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError("User not found", 404);
    }

    const user = await User.findById(userId);

    if (!user || user.status !== "active") {
      throw new AppError("User not found", 404);
    }

    if (!user.businessId) {
      throw new AppError("User business is not available", 403);
    }

    const access = await accessControlService.resolveAccess(user);

    return {
      ...user.toJSON(),
      isOwner: access.isOwner,
      permissions: access.permissions,
      role: access.role,
      business: access.business,
      subscription: access.subscription,
    };
  }
}

export default new AuthService();
