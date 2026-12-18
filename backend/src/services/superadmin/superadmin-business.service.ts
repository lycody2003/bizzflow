import mongoose from "mongoose";
import { z } from "zod";

import Business from "@models/business.model";
import BusinessSubscription from "@models/business-subscription.model";
import SubscriptionPlan from "@models/subscription-plan.model";
import User from "@models/user.model";
import AppError from "@shared-errors/app.error";
import {
  isSubscriptionModuleKey,
} from "../../shared/constants/subscription-modules";
import {
  resolveSubscriptionStatus,
} from "@services/subscriptions/subscription-access.service";

import type {
  assignSuperAdminSubscriptionSchema,
  getSuperAdminBusinessesSchema,
} from "@validations/superadmin.validation";

type GetBusinessesQuery = z.infer<
  typeof getSuperAdminBusinessesSchema
>["query"];
type AssignSubscriptionInput = z.infer<
  typeof assignSuperAdminSubscriptionSchema
>["body"];

export interface SubscriptionView {
  status: "none" | "active" | "inactive" | "expired";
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
  notes: string | null;
}

class SuperAdminBusinessService {
  private async buildItems(businesses: any[]) {
    if (!businesses.length) return [];

    const businessIds = businesses.map((business) => business._id);
    const ownerIds = businesses.map((business) => business.ownerId);

    const [owners, subscriptions, staffCounts] = await Promise.all([
      User.find({ _id: { $in: ownerIds } })
        .select("firstName lastName email")
        .lean(),
      BusinessSubscription.find({ businessId: { $in: businessIds } }).lean(),
      User.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
        {
          $match: {
            businessId: { $in: businessIds },
            roleId: { $exists: true, $ne: null },
          },
        },
        { $group: { _id: "$businessId", count: { $sum: 1 } } },
      ]),
    ]);

    const planIds = subscriptions.map(
      (subscription: any) => subscription.planId,
    );
    const plans = await SubscriptionPlan.find({ _id: { $in: planIds } }).lean();

    const ownerById = new Map(
      owners.map((owner: any) => [String(owner._id), owner] as const),
    );
    const subscriptionByBusinessId = new Map(
      subscriptions.map(
        (subscription: any) =>
          [String(subscription.businessId), subscription] as const,
      ),
    );
    const planById = new Map(
      plans.map((plan: any) => [String(plan._id), plan] as const),
    );
    const staffCountByBusinessId = new Map(
      staffCounts.map((row) => [String(row._id), row.count] as const),
    );

    return businesses.map((business: any) => {
      const owner = ownerById.get(String(business.ownerId));
      const subscription: any = subscriptionByBusinessId.get(
        String(business._id),
      );
      const plan: any = subscription
        ? planById.get(String(subscription.planId))
        : null;
      const status = resolveSubscriptionStatus(subscription, Boolean(plan));

      const subscriptionView: SubscriptionView = {
        status,
        planId: plan ? String(plan._id) : subscription?.planId
          ? String(subscription.planId)
          : null,
        planName: plan?.name ?? null,
        price: plan ? Number(plan.price) : null,
        currency: plan?.currency ?? null,
        billingCycle: plan?.billingCycle ?? null,
        modules:
          status === "active" && Array.isArray(plan?.modules)
            ? plan.modules.filter(isSubscriptionModuleKey)
            : [],
        staffLimit: plan?.staffLimit ?? null,
        staffCount: staffCountByBusinessId.get(String(business._id)) ?? 0,
        startsAt: subscription?.startsAt ?? null,
        endsAt: subscription?.endsAt ?? null,
        notes: subscription?.notes ?? null,
      };

      return {
        id: String(business._id),
        name: business.name,
        status: business.status,
        logoUrl: business.logoUrl ?? null,
        createdAt: business.createdAt,
        owner: owner
          ? {
              id: String(owner._id),
              firstName: owner.firstName,
              lastName: owner.lastName,
              email: owner.email,
            }
          : null,
        subscription: subscriptionView,
      };
    });
  }

  async getAll(query: GetBusinessesQuery) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));

    const allBusinesses = await Business.find({})
      .sort({ createdAt: -1, _id: -1 })
      .lean();
    const items = await this.buildItems(allBusinesses);

    const search = query.search.trim().toLowerCase();

    const filtered = items.filter((item) => {
      if (search) {
        const owner = item.owner;
        const haystacks = [
          item.name,
          owner?.firstName,
          owner?.lastName,
          owner ? `${owner.firstName} ${owner.lastName}` : "",
          owner?.email,
        ]
          .filter(Boolean)
          .map((value) => String(value).toLowerCase());

        if (!haystacks.some((value) => value.includes(search))) {
          return false;
        }
      }

      if (
        query.subscriptionStatus !== "all" &&
        item.subscription.status !== query.subscriptionStatus
      ) {
        return false;
      }

      if (query.planId && item.subscription.planId !== query.planId) {
        return false;
      }

      return true;
    });

    return {
      items: filtered.slice((page - 1) * limit, page * limit),
      pagination: {
        total: filtered.length,
        page,
        limit,
        totalPages: Math.ceil(filtered.length / limit),
      },
    };
  }

  async getById(businessId: string) {
    const business: any = await Business.findById(businessId).lean();

    if (!business) {
      throw new AppError("Business not found.", 404);
    }

    const [item] = await this.buildItems([business]);
    return item;
  }

  async assignSubscription(
    adminId: string,
    businessId: string,
    input: AssignSubscriptionInput,
  ) {
    const business: any = await Business.findById(businessId)
      .select("_id")
      .lean();
    const plan: any = await SubscriptionPlan.findById(input.planId).lean();

    if (!business) {
      throw new AppError("Business not found.", 404);
    }

    if (!plan) {
      throw new AppError("Subscription plan not found.", 404);
    }

    const existing = await BusinessSubscription.findOne({ businessId });

    if (
      !plan.isActive &&
      (!existing || String(existing.planId) !== String(input.planId))
    ) {
      throw new AppError(
        "This subscription plan is inactive and cannot be assigned.",
        400,
      );
    }

    let endsAt: Date | null = null;

    if (input.endsAt) {
      endsAt = new Date(`${input.endsAt}T23:59:59.999Z`);

      if (Number.isNaN(endsAt.getTime())) {
        throw new AppError("Invalid subscription end date.", 400);
      }

      if (endsAt.getTime() <= Date.now()) {
        throw new AppError("Subscription end date must be in the future.", 400);
      }
    }

    const planChanged =
      !!existing && String(existing.planId) !== String(input.planId);
    const notes =
      input.notes === undefined
        ? existing?.notes ?? null
        : input.notes?.trim() || null;

    if (existing) {
      existing.planId = new mongoose.Types.ObjectId(input.planId);
      existing.status = input.status;
      existing.endsAt = endsAt;
      existing.notes = notes;
      existing.assignedBy = new mongoose.Types.ObjectId(adminId);

      if (planChanged) {
        existing.startsAt = new Date();
      }

      await existing.save();
    } else {
      await BusinessSubscription.create({
        businessId: new mongoose.Types.ObjectId(businessId),
        planId: new mongoose.Types.ObjectId(input.planId),
        status: input.status,
        startsAt: new Date(),
        endsAt,
        notes,
        assignedBy: new mongoose.Types.ObjectId(adminId),
      });
    }

    return this.getById(businessId);
  }
}

export default new SuperAdminBusinessService();
