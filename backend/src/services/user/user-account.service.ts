import mongoose from "mongoose";

import User from "@models/user.model";
import RefreshToken from "@models/refresh-token.model";
import AppError from "@shared-errors/app.error";
import passwordService from "@services/auth/password.service";

interface UpdateProfileInput {
  userId: string;
  firstName: string;
  lastName: string;
}

interface ChangePasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
}

class UserAccountService {
  async updateProfile(input: UpdateProfileInput) {
    if (!mongoose.isValidObjectId(input.userId)) {
      throw new AppError("User not found", 404);
    }

    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();

    const user = await User.findById(input.userId);

    if (!user || user.status !== "active") {
      throw new AppError("User not found", 404);
    }

    user.firstName = firstName;
    user.lastName = lastName;

    await user.save();

    return {
      _id: user._id.toString(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      avatarUrl: user.avatarUrl,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async changePassword(input: ChangePasswordInput): Promise<void> {
    if (!mongoose.isValidObjectId(input.userId)) {
      throw new AppError("User not found", 404);
    }

    const user = await User.findById(input.userId).select("+passwordHash");

    if (!user || user.status !== "active") {
      throw new AppError("User not found", 404);
    }

    const isCurrentPasswordValid =
      await passwordService.comparePassword(
        input.currentPassword,
        user.passwordHash,
      );

    if (!isCurrentPasswordValid) {
      throw new AppError("Current password is incorrect", 400);
    }

    const isSamePassword = await passwordService.comparePassword(
      input.newPassword,
      user.passwordHash,
    );

    if (isSamePassword) {
      throw new AppError(
        "New password must be different from current password",
        400,
      );
    }

    const newPasswordHash = await passwordService.hashPassword(
      input.newPassword,
    );

    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        const updated = await User.findOneAndUpdate(
          {
            _id: user._id,
            status: "active",
            passwordHash: user.passwordHash,
          },
          {
            $set: { passwordHash: newPasswordHash },
            $inc: { tokenVersion: 1 },
          },
          { new: true, session },
        );

        if (!updated) {
          throw new AppError(
            "Your password changed before this request completed. Please sign in again.",
            409,
          );
        }

        // A password change must invalidate every existing session, including
        // refresh tokens that may already have been stolen by an attacker.
        await RefreshToken.updateMany(
          {
            userId: user._id,
            revokedAt: null,
          },
          { $set: { revokedAt: new Date() } },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }
  }
}

export default new UserAccountService();
