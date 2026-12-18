import BusinessSubscription from "@models/business-subscription.model";
import SubscriptionPlan from "@models/subscription-plan.model";
import User from "@models/user.model";
import {
  SUBSCRIPTION_MODULE_KEYS,
  isSubscriptionModuleKey,
} from "../../shared/constants/subscription-modules";

export type SubscriptionAccessStatus =
  | "none"
  | "active"
  | "inactive"
  | "expired";

export function resolveSubscriptionStatus(
  subscription: { status?: string; endsAt?: Date | null } | null | undefined,
  planExists: boolean,
  now: Date = new Date(),
): SubscriptionAccessStatus {
  if (!subscription) return "none";
  if (!planExists) return "inactive";

  const expired =
    !!subscription.endsAt &&
    new Date(subscription.endsAt).getTime() <= now.getTime();

  if (subscription.status === "active") {
    return expired ? "expired" : "active";
  }

  return expired ? "expired" : "inactive";
}

export interface EffectiveSubscription {
  hasSubscription: boolean;
  status: SubscriptionAccessStatus;
  planId: string | null;
  planName: string | null;
  price: number | null;
  currency: "USD" | "KHR" | null;
  billingCycle: "monthly" | "yearly" | null;
  modules: string[];
  staffLimit: number | null;
  staffCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
}

class SubscriptionAccessService {
  async getForBusiness(businessId: string): Promise<EffectiveSubscription> {
    const subscription: any = await BusinessSubscription.findOne({
      businessId,
    }).lean();
    const staffCount = await User.countDocuments({
      businessId,
      roleId: { $exists: true, $ne: null },
    });

    if (!subscription) {
      return {
        hasSubscription: false,
        status: "none",
        planId: null,
        planName: null,
        price: null,
        currency: null,
        billingCycle: null,
        modules: [...SUBSCRIPTION_MODULE_KEYS],
        staffLimit: null,
        staffCount,
        startsAt: null,
        endsAt: null,
      };
    }

    const plan: any = await SubscriptionPlan.findById(subscription.planId).lean();
    const status = resolveSubscriptionStatus(subscription, !!plan);

    if (!plan) {
      return {
        hasSubscription: true,
        status,
        planId: null,
        planName: null,
        price: null,
        currency: null,
        billingCycle: null,
        modules: [],
        staffLimit: 0,
        staffCount,
        startsAt: subscription.startsAt ?? null,
        endsAt: subscription.endsAt ?? null,
      };
    }

    const planModules = Array.isArray(plan.modules)
      ? plan.modules.filter(isSubscriptionModuleKey)
      : [];

    return {
      hasSubscription: true,
      status,
      planId: String(plan._id),
      planName: plan.name,
      price: Number(plan.price),
      currency: plan.currency,
      billingCycle: plan.billingCycle,
      modules: status === "active" ? planModules : [],
      staffLimit: plan.staffLimit ?? null,
      staffCount,
      startsAt: subscription.startsAt ?? null,
      endsAt: subscription.endsAt ?? null,
    };
  }
}

export default new SubscriptionAccessService();
