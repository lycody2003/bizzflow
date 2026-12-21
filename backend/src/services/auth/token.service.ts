import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

import configEnv from "@configs/env";
import AppError from "@shared-errors/app.error";

interface AccessTokenPayload {
  sub: string;
  email: string;
  type: "access" | "superadmin";
  ver?: number;
}

interface VerifiedAccessToken {
  userId: string;
  email: string;
  tokenVersion: number;
}

interface RefreshTokenResult {
  token: string;
  tokenHash: string;
  expiresAt: Date;
}

class TokenService {
  private signAccessToken(
    payload: { userId: string; email: string; tokenVersion?: number },
    type: AccessTokenPayload["type"],
  ): string {
    const tokenPayload: AccessTokenPayload = {
      sub: payload.userId,
      email: payload.email,
      type,
      ver: payload.tokenVersion ?? 0,
    };

    return jwt.sign(tokenPayload, configEnv.JWT_ACCESS_SECRET, {
      expiresIn:
        configEnv.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions["expiresIn"],
      algorithm: "HS256",
    });
  }

  generateAccessToken(payload: {
    userId: string;
    email: string;
    tokenVersion?: number;
  }): string {
    return this.signAccessToken(payload, "access");
  }

  generateSuperAdminAccessToken(payload: {
    userId: string;
    email: string;
    tokenVersion?: number;
  }): string {
    return this.signAccessToken(payload, "superadmin");
  }

  private verifyAccessTokenOfType(
    token: string,
    expectedType: AccessTokenPayload["type"],
  ): VerifiedAccessToken {
    try {
      const decoded = jwt.verify(token, configEnv.JWT_ACCESS_SECRET, {
        algorithms: ["HS256"],
      });

      if (
        typeof decoded === "string" ||
        !decoded.sub ||
        typeof decoded.email !== "string" ||
        decoded.type !== expectedType
      ) {
        throw new AppError("Invalid access token", 401);
      }

      const tokenVersion = decoded.ver ?? 0;

      if (
        typeof tokenVersion !== "number" ||
        !Number.isInteger(tokenVersion) ||
        tokenVersion < 0
      ) {
        throw new AppError("Invalid access token", 401);
      }

      return {
        userId: decoded.sub,
        email: decoded.email,
        tokenVersion,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError("Invalid or expired access token", 401);
    }
  }

  verifyAccessToken(token: string): VerifiedAccessToken {
    return this.verifyAccessTokenOfType(token, "access");
  }

  verifySuperAdminAccessToken(token: string): VerifiedAccessToken {
    return this.verifyAccessTokenOfType(token, "superadmin");
  }

  generateRefreshToken(): RefreshTokenResult {
    const token = randomBytes(64).toString("hex");

    const tokenHash = this.hashToken(token);

    const expiresAt = new Date(
      Date.now() + configEnv.JWT_REFRESH_EXPIRES_IN_MS,
    );

    return {
      token,
      tokenHash,
      expiresAt,
    };
  }

  hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}

export default new TokenService();
