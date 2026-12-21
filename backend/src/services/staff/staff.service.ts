import mongoose from "mongoose";

import Business from "@models/business.model";
import BusinessRole from "@models/business-role.model";
import User from "@models/user.model";
import RefreshToken from "@models/refresh-token.model";
import AppError from "@shared-errors/app.error";
import passwordService from "@services/auth/password.service";
import subscriptionAccessService from "@services/subscriptions/subscription-access.service";

import type {
  CreateStaffBody,
  GetStaffQuery,
  UpdateStaffBody,
} from "@validations/staff.validation";

interface StaffRole {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  isActive: boolean;
}

interface StaffMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  roleId: string;
  role: StaffRole | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

class StaffService {
  private async verifyBusinessOwnership(
    userId: string,
    businessId: string,
  ): Promise<void> {
    const business = await Business.findOne({
      _id: businessId,
      ownerId: userId,
      status: "active",
    }).select("_id");

    if (!business) {
      throw new AppError("Business not found.", 404);
    }
  }

  private async getRole(
    businessId: string,
    roleId: string,
  ): Promise<any | null> {
    return BusinessRole.findOne({
      _id: roleId,
      businessId,
    }).lean();
  }

  private async getActiveRole(
    businessId: string,
    roleId: string,
  ): Promise<any> {
    const role = await this.getRole(businessId, roleId);

    if (!role || !role.isActive) {
      throw new AppError(
        "The selected staff role is not active or does not exist.",
        400,
      );
    }

    return role;
  }

  private toStaffMember(user: any, role: any | null): StaffMember {
    return {
      id: String(user._id),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      status: user.status,
      roleId: String(user.roleId),
      role: role
        ? {
            id: String(role._id),
            name: role.name,
            description: role.description || "",
            permissions: Array.isArray(role.permissions)
              ? role.permissions
              : [],
            isActive: role.isActive,
          }
        : null,
      lastLoginAt: user.lastLoginAt ?? null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private handleDatabaseError(error: unknown): never {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new AppError("Email is already registered.", 409);
    }

    throw error;
  }

  private async revokeSessions(userId: unknown): Promise<void> {
    await RefreshToken.updateMany(
      {
        userId,
        revokedAt: null,
      },
      {
        $set: { revokedAt: new Date() },
      },
    );
  }

  async getAll(
    userId: string,
    businessId: string,
    query: GetStaffQuery,
  ) {
    await this.verifyBusinessOwnership(userId, businessId);

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));

    const filter: Record<string, unknown> = {
      businessId,
      roleId: { $exists: true, $ne: null },
    };

    if (query.status === "active" || query.status === "inactive") {
      filter.status = query.status;
    }

    if (query.roleId) {
      filter.roleId = new mongoose.Types.ObjectId(query.roleId);
    }

    const search = query.search.trim();

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escapedSearch, "i");

      filter.$or = [
        { firstName: searchRegex },
        { lastName: searchRegex },
        { email: searchRegex },
      ];
    }

    const [users, total, roles] = await Promise.all([
      User.find(filter)
        .select("firstName lastName email status roleId lastLoginAt createdAt updatedAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
      BusinessRole.find({ businessId }).lean(),
    ]);

    const roleMap = new Map(
      roles.map((role: any) => [String(role._id), role]),
    );

    return {
      items: users.map((user: any) =>
        this.toStaffMember(user, roleMap.get(String(user.roleId)) ?? null),
      ),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getById(userId: string, businessId: string, staffId: string) {
    await this.verifyBusinessOwnership(userId, businessId);

    if (!mongoose.isValidObjectId(staffId)) {
      throw new AppError("Invalid staff ID.", 400);
    }

    const user = await User.findOne({
      _id: staffId,
      businessId,
      roleId: { $exists: true, $ne: null },
    })
      .select("firstName lastName email status roleId lastLoginAt createdAt updatedAt")
      .lean();

    if (!user) {
      throw new AppError("Staff member not found.", 404);
    }

    const role = await this.getRole(businessId, String((user as any).roleId));

    return this.toStaffMember(user, role);
  }

  async create(
    userId: string,
    businessId: string,
    input: CreateStaffBody,
  ): Promise<StaffMember> {
    await this.verifyBusinessOwnership(userId, businessId);

    const subscription = await subscriptionAccessService.getForBusiness(
      businessId,
    );

    if (
      subscription.status === "active" &&
      subscription.staffLimit !== null &&
      subscription.staffCount >= subscription.staffLimit
    ) {
      throw new AppError(
        `Your current plan allows up to ${subscription.staffLimit} staff ${
          subscription.staffLimit === 1 ? "account" : "accounts"
        }. Upgrade your plan to add more staff.`,
        403,
      );
    }

    const role = await this.getActiveRole(businessId, input.roleId);
    const email = input.email.trim().toLowerCase();

    const existing = await User.findOne({ email }).select("_id");

    if (existing) {
      throw new AppError("Email is already registered.", 409);
    }

    const passwordHash = await passwordService.hashPassword(input.password);

    try {
      const user = await User.create({
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        email,
        passwordHash,
        businessId,
        roleId: role._id,
        status: "active",
      });

      return this.toStaffMember(user.toObject(), role);
    } catch (error) {
      return this.handleDatabaseError(error);
    }
  }

  async update(
    userId: string,
    businessId: string,
    staffId: string,
    input: UpdateStaffBody,
  ): Promise<StaffMember> {
    await this.verifyBusinessOwnership(userId, businessId);

    const staff = await User.findOne({
      _id: staffId,
      businessId,
      roleId: { $exists: true, $ne: null },
    });

    if (!staff) {
      throw new AppError("Staff member not found.", 404);
    }

    const updateData: Record<string, unknown> = {};
    let revokeSessions = false;
    let invalidateAccessTokens = false;

    if (input.firstName !== undefined) {
      updateData.firstName = input.firstName.trim();
    }

    if (input.lastName !== undefined) {
      updateData.lastName = input.lastName.trim();
    }

    if (input.email !== undefined) {
      const email = input.email.trim().toLowerCase();

      if (email !== staff.email) {
        const existing = await User.findOne({
          email,
          _id: { $ne: staff._id },
        }).select("_id");

        if (existing) {
          throw new AppError("Email is already registered.", 409);
        }

        updateData.email = email;
      }
    }

    if (input.roleId !== undefined) {
      const role = await this.getActiveRole(businessId, input.roleId);
      updateData.roleId = role._id;
    }

    if (input.password !== undefined) {
      updateData.passwordHash = await passwordService.hashPassword(
        input.password,
      );
      revokeSessions = true;
      invalidateAccessTokens = true;
    }

    if (input.status !== undefined) {
      updateData.status = input.status;
      if (input.status !== "active") revokeSessions = true;
    }

    let updated: any;
    const updateOperation: Record<string, unknown> = {
      $set: updateData,
    };

    if (invalidateAccessTokens) {
      updateOperation.$inc = { tokenVersion: 1 };
    }

    try {
      updated = await User.findOneAndUpdate(
        { _id: staff._id, businessId, roleId: { $exists: true, $ne: null } },
        updateOperation,
        { new: true, runValidators: true },
      )
        .select("firstName lastName email status roleId lastLoginAt createdAt updatedAt")
        .lean();
    } catch (error) {
      return this.handleDatabaseError(error);
    }

    if (!updated) {
      throw new AppError("Staff member not found.", 404);
    }

    if (revokeSessions) {
      await this.revokeSessions(staff._id);
    }

    const role = await this.getRole(businessId, String(updated.roleId));

    return this.toStaffMember(updated, role);
  }

  async setStatus(
    userId: string,
    businessId: string,
    staffId: string,
    status: "active" | "inactive",
  ): Promise<StaffMember> {
    await this.verifyBusinessOwnership(userId, businessId);

    const updated: any = await User.findOneAndUpdate(
      {
        _id: staffId,
        businessId,
        roleId: { $exists: true, $ne: null },
      },
      { $set: { status } },
      { new: true, runValidators: true },
    )
      .select("firstName lastName email status roleId lastLoginAt createdAt updatedAt")
      .lean();

    if (!updated) {
      throw new AppError("Staff member not found.", 404);
    }

    if (status === "inactive") {
      await this.revokeSessions(updated._id);
    }

    const role = await this.getRole(businessId, String(updated.roleId));

    return this.toStaffMember(updated, role);
  }
}

export default new StaffService();
