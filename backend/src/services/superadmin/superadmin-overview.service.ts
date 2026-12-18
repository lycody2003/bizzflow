import Business from "@models/business.model";
import BusinessSubscription from "@models/business-subscription.model";
import SubscriptionPlan from "@models/subscription-plan.model";
import {
  resolveSubscriptionStatus,
} from "@services/subscriptions/subscription-access.service";
import superAdminBusinessService from "@services/superadmin/superadmin-business.service";

class SuperAdminOverviewService {
  private round(value: number, currency: "USD" | "KHR") {
    const factor = currency === "USD" ? 100 : 1;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  async getOverview() {
    const [businesses, subscriptions, plans, recentBusinessesResult] =
      await Promise.all([
        Business.find({}).select("_id name status createdAt").lean(),
        BusinessSubscription.find({}).lean(),
        SubscriptionPlan.find({}).lean(),
        superAdminBusinessService.getAll({
          search: "",
          subscriptionStatus: "all",
          page: 1,
          limit: 5,
        }),
      ]);

    const businessById = new Map(
      businesses.map((business: any) => [String(business._id), business] as const),
    );
    const planById = new Map(
      plans.map((plan: any) => [String(plan._id), plan] as const),
    );

    const subscriptionStatus = {
      active: 0,
      inactive: 0,
      expired: 0,
      none: 0,
    };
    const businessIdsWithSubscription = new Set<string>();
    const mrr = { USD: 0, KHR: 0 };
    const planSubscribers = new Map<string, number>();
    const expiringSoon: Array<{
      businessId: string;
      businessName: string;
      planName: string;
      endsAt: Date;
      daysLeft: number;
    }> = [];

    const now = new Date();

    for (const subscription of subscriptions as any[]) {
      businessIdsWithSubscription.add(String(subscription.businessId));
      const plan: any = planById.get(String(subscription.planId));
      const status = resolveSubscriptionStatus(subscription, Boolean(plan));
      subscriptionStatus[status] += 1;

      if (status === "active" && plan) {
        planSubscribers.set(
          String(plan._id),
          (planSubscribers.get(String(plan._id)) ?? 0) + 1,
        );

        const price = Number(plan.price) || 0;
        const monthly =
          plan.billingCycle === "yearly" ? price / 12 : price;

        if (plan.currency === "KHR") mrr.KHR += monthly;
        else if (plan.currency === "USD") mrr.USD += monthly;

        if (subscription.endsAt) {
          const endsAt = new Date(subscription.endsAt);
          const daysLeft = Math.ceil(
            (endsAt.getTime() - now.getTime()) / 86_400_000,
          );

          if (daysLeft >= 0 && daysLeft <= 14) {
            const business = businessById.get(String(subscription.businessId));
            expiringSoon.push({
              businessId: String(subscription.businessId),
              businessName: business?.name ?? "Business",
              planName: plan.name,
              endsAt,
              daysLeft,
            });
          }
        }
      }
    }

    const unassignedBusinesses = businesses.filter(
      (business: any) =>
        !businessIdsWithSubscription.has(String(business._id)),
    ).length;
    subscriptionStatus.none = unassignedBusinesses;

    return {
      totals: {
        businesses: businesses.length,
        activeBusinesses: businesses.filter(
          (business: any) => business.status === "active",
        ).length,
        plans: plans.length,
        activePlans: plans.filter((plan: any) => plan.isActive).length,
        activeSubscriptions: subscriptionStatus.active,
        unassignedBusinesses,
      },
      subscriptionStatus,
      mrr: {
        USD: this.round(mrr.USD, "USD"),
        KHR: this.round(mrr.KHR, "KHR"),
      },
      planBreakdown: plans
        .map((plan: any) => ({
          planId: String(plan._id),
          planName: plan.name,
          price: Number(plan.price),
          currency: plan.currency,
          billingCycle: plan.billingCycle,
          isActive: plan.isActive,
          activeSubscribers: planSubscribers.get(String(plan._id)) ?? 0,
        }))
        .sort(
          (a: any, b: any) =>
            b.activeSubscribers - a.activeSubscribers ||
            a.price - b.price ||
            a.planName.localeCompare(b.planName),
        ),
      expiringSoon: expiringSoon
        .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())
        .slice(0, 5),
      recentBusinesses: recentBusinessesResult.items,
      generatedAt: new Date(),
    };
  }
}

export default new SuperAdminOverviewService();
