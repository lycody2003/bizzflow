import BusinessSubscription from "@models/business-subscription.model";
import SubscriptionPlan from "@models/subscription-plan.model";
import AppError from "@shared-errors/app.error";
import { z } from "zod";
import {
  resolveSubscriptionStatus,
} from "@services/subscriptions/subscription-access.service";

import { createSuperAdminPlanSchema } from "@validations/superadmin.validation";
import type {
  getSuperAdminPlansSchema,
  updateSuperAdminPlanSchema,
} from "@validations/superadmin.validation";

type CreatePlanInput = z.infer<typeof createSuperAdminPlanSchema>["body"];
type UpdatePlanInput = z.infer<typeof updateSuperAdminPlanSchema>["body"];
type GetPlansQuery = z.infer<typeof getSuperAdminPlansSchema>["query"];

class SuperAdminPlanService {
  private async getActiveSubscriberCounts(plans: any[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (!plans.length) return counts;

    const planById = new Map(
      plans.map((plan) => [String(plan._id), plan] as const),
    );
    const subscriptions = await BusinessSubscription.find({
      planId: { $in: plans.map((plan) => plan._id) },
    })
      .select("planId status endsAt")
      .lean();

    for (const subscription of subscriptions as any[]) {
      const plan = planById.get(String(subscription.planId));
      const status = resolveSubscriptionStatus(subscription, Boolean(plan));

      if (status === "active") {
        const key = String(subscription.planId);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }

    return counts;
  }

  private toPlan(plan: any, subscriberCount: number) {
    return {
      id: String(plan._id),
      name: plan.name,
      description: plan.description || "",
      price: Number(plan.price),
      currency: plan.currency,
      billingCycle: plan.billingCycle,
      modules: Array.isArray(plan.modules) ? plan.modules : [],
      staffLimit: plan.staffLimit ?? null,
      isActive: plan.isActive,
      subscriberCount,
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
  }

  async getAll(query: GetPlansQuery) {
    const filter: Record<string, unknown> = {};

    if (query.status === "active") filter.isActive = true;
    else if (query.status === "inactive") filter.isActive = false;

    const search = query.search.trim();

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchRegex = new RegExp(escaped, "i");
      filter.$or = [
        { name: searchRegex },
        { description: searchRegex },
      ];
    }

    const plans: any[] = await SubscriptionPlan.find(filter)
      .sort({ isActive: -1, price: 1, name: 1 })
      .lean();
    const counts = await this.getActiveSubscriberCounts(plans);

    return plans.map((plan) =>
      this.toPlan(plan, counts.get(String(plan._id)) ?? 0),
    );
  }

  async create(input: CreatePlanInput) {
    const name = input.name.trim();
    const existing = await SubscriptionPlan.findOne({
      nameKey: name.toLowerCase(),
    }).select("_id");

    if (existing) {
      throw new AppError("A plan with this name already exists.", 409);
    }

    try {
      const plan: any = await SubscriptionPlan.create({
        ...input,
        name,
        nameKey: name.toLowerCase(),
        modules: [...new Set(input.modules)],
      });

      return this.toPlan(plan.toObject(), 0);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        throw new AppError("A plan with this name already exists.", 409);
      }

      throw error;
    }
  }

  async update(planId: string, input: UpdatePlanInput) {
    const updateData: Record<string, unknown> = { ...input };

    if (input.name !== undefined) {
      const existing = await SubscriptionPlan.findOne({
        nameKey: input.name.trim().toLowerCase(),
        _id: { $ne: planId },
      }).select("_id");

      if (existing) {
        throw new AppError("A plan with this name already exists.", 409);
      }

      updateData.name = input.name.trim();
      updateData.nameKey = input.name.trim().toLowerCase();
    }

    if (input.modules !== undefined) {
      updateData.modules = [...new Set(input.modules)];
    }

    let updated: any;

    try {
      updated = await SubscriptionPlan.findByIdAndUpdate(
        planId,
        { $set: updateData },
        { new: true, runValidators: true },
      ).lean();
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        throw new AppError("A plan with this name already exists.", 409);
      }

      throw error;
    }

    if (!updated) {
      throw new AppError("Subscription plan not found.", 404);
    }

    const counts = await this.getActiveSubscriberCounts([updated]);

    return this.toPlan(updated, counts.get(String(updated._id)) ?? 0);
  }
}

export default new SuperAdminPlanService();
