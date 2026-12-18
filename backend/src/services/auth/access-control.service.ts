import Business from "@models/business.model";
import BusinessRole from "@models/business-role.model";
import { PERMISSION_KEYS } from "../../shared/constants/permission-catalog";
import { getPermissionModule } from "../../shared/constants/subscription-modules";
import subscriptionAccessService, {
  type EffectiveSubscription,
} from "@services/subscriptions/subscription-access.service";
import AppError from "@shared-errors/app.error";

export interface RoleAccess {
  id: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface UserAccessProfile {
  isOwner: boolean;
  permissions: string[];
  role: RoleAccess | null;
  business: {
    id: string;
    name: string;
    status: string;
  };
  subscription: EffectiveSubscription;
}

interface UserAccessSubject {
  _id: unknown;
  businessId: unknown;
  roleId?: unknown;
}

class AccessControlService {
  /**
   * Resolve what an authenticated user is allowed to access.
   *
   * Owners receive every permission in the current catalog. Staff users
   * receive only the permissions of their active, business-scoped role.
   */
  async resolveAccess(user: UserAccessSubject): Promise<UserAccessProfile> {
    if (!user.businessId) {
      throw new AppError("User business is not available", 403);
    }

    const business: any = await Business.findOne({
      _id: user.businessId,
      status: "active",
    })
      .select("name ownerId status")
      .lean();

    if (!business) {
      throw new AppError("Business not found or inactive", 403);
    }

    const businessProfile = {
      id: String(business._id),
      name: business.name,
      status: business.status,
    };

    const subscription = await subscriptionAccessService.getForBusiness(
      String(business._id),
    );

    if (String(business.ownerId) === String(user._id)) {
      return {
        isOwner: true,
        permissions: this.applySubscription(
          [...PERMISSION_KEYS],
          subscription,
        ),
        role: null,
        business: businessProfile,
        subscription,
      };
    }

    if (!user.roleId) {
      throw new AppError(
        "Your staff account has no role assigned. Contact your business owner.",
        403,
      );
    }

    const role: any = await BusinessRole.findOne({
      _id: user.roleId,
      businessId: user.businessId,
      isActive: true,
    })
      .select("name description permissions")
      .lean();

    if (!role) {
      throw new AppError(
        "Your staff role is no longer active. Contact your business owner.",
        403,
      );
    }

    return {
      isOwner: false,
      permissions: this.applySubscription(
        Array.isArray(role.permissions) ? role.permissions : [],
        subscription,
      ),
      role: {
        id: String(role._id),
        name: role.name,
        description: role.description || "",
        permissions: Array.isArray(role.permissions) ? role.permissions : [],
      },
      business: businessProfile,
      subscription,
    };
  }

  private applySubscription(
    permissions: string[],
    subscription: EffectiveSubscription,
  ): string[] {
    // A business must have an active subscription before module permissions apply.
    if (subscription.status !== "active") return [];

    const allowedModules = new Set(subscription.modules);

    return permissions.filter((permission) =>
      allowedModules.has(getPermissionModule(permission)),
    );
  }
}

export default new AccessControlService();
