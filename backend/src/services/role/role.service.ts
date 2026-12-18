import type { FilterQuery } from "mongoose";

import Business from "@models/business.model";
import BusinessRole, {
  type BusinessRoleDocument,
} from "@models/business-role.model";

import AppError from "@shared-errors/app.error";

import type {
  CreateRoleBody,
  GetRolesQuery,
  UpdateRoleBody,
} from "@validations/role.validation";

class RoleService {
  /**
   * Verify that the authenticated user owns the requested business.
   *
   * Authentication alone is not sufficient for Owner Business operations.
   */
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

  private handleDatabaseError(error: unknown): never {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new AppError(
        "A role with this name already exists in your business.",
        409,
      );
    }

    throw error;
  }

  async getAll(
    userId: string,
    businessId: string,
    filters: GetRolesQuery,
  ) {
    await this.verifyBusinessOwnership(userId, businessId);

    const query: FilterQuery<BusinessRoleDocument> = {
      businessId,
    };

    if (filters.status === "active") {
      query.isActive = true;
    } else if (filters.status === "inactive") {
      query.isActive = false;
    }

    const search = filters.search.trim();

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escapedSearch, "i");

      query.$or = [
        { name: searchRegex },
        { description: searchRegex },
      ];
    }

    return BusinessRole.find(query).sort({ name: 1 });
  }

  async create(
    userId: string,
    businessId: string,
    input: CreateRoleBody,
  ) {
    await this.verifyBusinessOwnership(userId, businessId);

    try {
      return await BusinessRole.create({
        businessId,
        name: input.name.trim(),
        nameKey: input.name.trim().toLowerCase(),
        description: input.description.trim(),
        permissions: input.permissions,
      });
    } catch (error) {
      return this.handleDatabaseError(error);
    }
  }

  async update(
    userId: string,
    businessId: string,
    roleId: string,
    input: UpdateRoleBody,
  ) {
    await this.verifyBusinessOwnership(userId, businessId);

    const updateData: Record<string, unknown> = {
      ...input,
    };

    if (input.name !== undefined) {
      updateData.name = input.name.trim();
      updateData.nameKey = input.name.trim().toLowerCase();
    }

    try {
      const role = await BusinessRole.findOneAndUpdate(
        {
          _id: roleId,
          businessId,
        },
        {
          $set: updateData,
        },
        {
          new: true,
          runValidators: true,
        },
      );

      if (!role) {
        throw new AppError("Role not found.", 404);
      }

      return role;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      return this.handleDatabaseError(error);
    }
  }

  async deactivate(
    userId: string,
    businessId: string,
    roleId: string,
  ) {
    await this.verifyBusinessOwnership(userId, businessId);

    const role = await BusinessRole.findOneAndUpdate(
      {
        _id: roleId,
        businessId,
        isActive: true,
      },
      {
        $set: {
          isActive: false,
        },
      },
      {
        new: true,
      },
    );

    if (!role) {
      throw new AppError("Role not found.", 404);
    }

    return role;
  }
}

export default new RoleService();
