import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Decimal from "decimal.js";

import configEnv from "@configs/env";
import Business from "@models/business.model";
import BusinessSubscription from "@models/business-subscription.model";
import SubscriptionPayment from "@models/subscription-payment.model";
import SubscriptionPlan from "@models/subscription-plan.model";
import AppError from "@shared-errors/app.error";
import {
  PayWayPreflightError,
} from "@services/payments/payway-checkout.service";
import {
  platformPayWayCheckoutService,
  platformPayWayCloseTransactionService,
  platformPayWayTransactionVerificationService,
} from "@services/payments/platform-payway.service";
import platformPaymentConfigService from "@services/payments/platform-payment-config.service";
import subscriptionAccessService from "@services/subscriptions/subscription-access.service";
import {
  SUBSCRIPTION_MODULE_CATALOG,
} from "../../shared/constants/subscription-modules";

type BillingCycle = "monthly" | "yearly";

export interface PublicSubscriptionPayment {
  id: string;
  planId: string;
  planName: string;
  billingCycle: BillingCycle;
  amount: number;
  currency: "USD" | "KHR";
  status: string;
  qrString: string | null;
  qrImage: string | null;
  abapayDeeplink: string | null;
  checkoutQrUrl: string | null;
  expiresAt: Date | null;
  verifiedAt: Date | null;
  subscriptionPeriodEnd: Date | null;
  merchantTransactionId: string | null;
  createdAt: Date;
}

class SubscriptionBillingService {
  private addBillingCycle(date: Date, cycle: BillingCycle): Date {
    const result = new Date(date.getTime());

    if (cycle === "yearly") {
      result.setUTCFullYear(result.getUTCFullYear() + 1);
    } else {
      result.setUTCMonth(result.getUTCMonth() + 1);
    }

    return result;
  }

  private toPublicPayment(intent: any): PublicSubscriptionPayment {
    return {
      id: String(intent._id),
      planId: String(intent.planId),
      planName: intent.planName,
      billingCycle: intent.billingCycle,
      amount: Number(intent.amount.toString()),
      currency: intent.currency,
      status: intent.status,
      qrString: intent.qrString ?? null,
      qrImage: intent.qrImage ?? null,
      abapayDeeplink: intent.abapayDeeplink ?? null,
      checkoutQrUrl: intent.checkoutQrUrl ?? null,
      expiresAt: intent.expiresAt ?? null,
      verifiedAt: intent.verifiedAt ?? null,
      subscriptionPeriodEnd: intent.subscriptionPeriodEnd ?? null,
      merchantTransactionId: intent.merchantTransactionId ?? null,
      createdAt: intent.createdAt,
    };
  }

  private toPaymentHistory(intent: any) {
    return {
      id: String(intent._id),
      planId: String(intent.planId),
      planName: intent.planName,
      billingCycle: intent.billingCycle,
      amount: Number(intent.amount.toString()),
      currency: intent.currency,
      status: intent.status,
      createdAt: intent.createdAt,
      verifiedAt: intent.verifiedAt ?? null,
      subscriptionPeriodEnd: intent.subscriptionPeriodEnd ?? null,
    };
  }

  private async getPlanSummaries() {
    const plans: any[] = await SubscriptionPlan.find({ isActive: true })
      .sort({ price: 1, name: 1 })
      .lean();

    return plans.map((plan) => ({
      id: String(plan._id),
      name: plan.name,
      description: plan.description || "",
      price: Number(plan.price),
      currency: plan.currency,
      billingCycle: plan.billingCycle,
      modules: Array.isArray(plan.modules) ? plan.modules : [],
      staffLimit: plan.staffLimit ?? null,
    }));
  }

  async getOverview(businessId: string) {
    const now = new Date();
    const stalePendingBefore = new Date(now.getTime() - 30 * 60 * 1000);

    await SubscriptionPayment.updateMany(
      {
        businessId,
        status: "pending",
        $or: [
          { expiresAt: { $lte: now } },
          {
            expiresAt: null,
            createdAt: { $lte: stalePendingBefore },
          },
        ],
      },
      { $set: { status: "expired" } },
    );

    const [current, plans, paymentAvailability, pendingPayment, paymentHistory] =
      await Promise.all([
        subscriptionAccessService.getForBusiness(businessId),
        this.getPlanSummaries(),
        platformPaymentConfigService.getPaymentAvailability(),
        SubscriptionPayment.findOne({
          businessId,
          status: "pending",
          $or: [{ expiresAt: { $gt: now } }, { expiresAt: null }],
        })
          .sort({ createdAt: -1 })
          .lean(),
        SubscriptionPayment.find({ businessId })
          .sort({ createdAt: -1 })
          .limit(10)
          .lean(),
      ]);

    return {
      current,
      plans,
      payment: paymentAvailability,
      pendingPayment: pendingPayment
        ? this.toPublicPayment(pendingPayment)
        : null,
      payments: (paymentHistory as any[]).map((payment) =>
        this.toPaymentHistory(payment),
      ),
      moduleCatalog: SUBSCRIPTION_MODULE_CATALOG,
      generatedAt: new Date(),
    };
  }

  async checkout(
    businessId: string,
    userId: string,
    input: { planId: string; idempotencyKey: string },
  ) {
    const plan: any = await SubscriptionPlan.findById(input.planId).lean();

    if (!plan || !plan.isActive) {
      throw new AppError("This subscription plan is not available.", 404);
    }

    if (!Number.isFinite(Number(plan.price)) || Number(plan.price) <= 0) {
      throw new AppError(
        "This plan does not require payment. Contact the platform administrator to assign it.",
        400,
      );
    }

    const existingIdempotent: any = await SubscriptionPayment.findOne({
      businessId,
      idempotencyKey: input.idempotencyKey,
    }).lean();

    if (existingIdempotent) {
      if (String(existingIdempotent.planId) !== String(plan._id)) {
        throw new AppError(
          "This idempotency key belongs to another subscription plan.",
          409,
        );
      }

      return {
        payment: this.toPublicPayment(existingIdempotent),
        subscription: await subscriptionAccessService.getForBusiness(
          businessId,
        ),
      };
    }

    const existingSubscription: any = await BusinessSubscription.findOne({
      businessId,
    }).lean();

    if (
      existingSubscription &&
      existingSubscription.status === "active" &&
      String(existingSubscription.planId) === String(plan._id) &&
      existingSubscription.endsAt === null
    ) {
      throw new AppError(
        "Your current plan is already active without an expiry date.",
        409,
      );
    }

    const lockToken = randomUUID();
    const now = new Date();
    const lockedBusiness = await Business.findOneAndUpdate(
      {
        _id: businessId,
        status: "active",
        $or: [
          { billingCheckoutLockExpiresAt: { $lte: now } },
          { billingCheckoutLockExpiresAt: null },
          { billingCheckoutLockExpiresAt: { $exists: false } },
        ],
      },
      {
        $set: {
          billingCheckoutLockToken: lockToken,
          billingCheckoutLockExpiresAt: new Date(now.getTime() + 5 * 60 * 1000),
        },
      },
      { new: true },
    );

    if (!lockedBusiness) {
      throw new AppError(
        "Another subscription checkout is already in progress. Please wait and try again.",
        409,
      );
    }

    try {
      const lockedExisting: any = await SubscriptionPayment.findOne({
        businessId,
        idempotencyKey: input.idempotencyKey,
      }).lean();

      if (lockedExisting) {
        if (String(lockedExisting.planId) !== String(plan._id)) {
          throw new AppError(
            "This idempotency key belongs to another subscription plan.",
            409,
          );
        }

        return {
          payment: this.toPublicPayment(lockedExisting),
          subscription: await subscriptionAccessService.getForBusiness(
            businessId,
          ),
        };
      }

      const stalePendingBefore = new Date(now.getTime() - 30 * 60 * 1000);

      await SubscriptionPayment.updateMany(
        {
          businessId,
          status: "pending",
          $or: [
            { expiresAt: { $lte: now } },
            {
              expiresAt: null,
              createdAt: { $lte: stalePendingBefore },
            },
          ],
        },
        { $set: { status: "expired" } },
      );

      const pendingPayment = await SubscriptionPayment.findOne({
        businessId,
        status: "pending",
        $or: [{ expiresAt: { $gt: now } }, { expiresAt: null }],
      }).select("_id");

    if (pendingPayment) {
      throw new AppError(
        "You already have a pending KHQR payment. Continue it or cancel it from the subscription page.",
        409,
      );
    }

    const paymentAvailability =
      await platformPaymentConfigService.getPaymentAvailability();

    if (!paymentAvailability.available) {
      throw new AppError(
        "Subscription payments are not available right now. Please contact the platform administrator.",
        503,
      );
    }

    const environment = configEnv.PAYWAY_ENVIRONMENT;
    const currency = plan.currency as "USD" | "KHR";
    const amount = Number(plan.price);
    const amountString = currency === "USD" ? amount.toFixed(2) : String(amount);

    const merchantTransactionId =
      `SUB${Date.now().toString(36)}${randomBytes(3).toString("hex")}`
        .toUpperCase()
        .slice(0, 20);

    let intent: any;

    try {
      intent = await SubscriptionPayment.create({
        businessId,
        planId: plan._id,
        planName: plan.name,
        billingCycle: plan.billingCycle,
        amount: mongoose.Types.Decimal128.fromString(amountString),
        currency,
        environment,
        status: "pending",
        idempotencyKey: input.idempotencyKey.trim(),
        merchantTransactionId,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        createdBy: userId,
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        throw new AppError(
          "A payment for this request already exists. Please reload the subscription page.",
          409,
        );
      }

      throw error;
    }

    const reqTime = new Date()
      .toISOString()
      .replace(/[-:TZ.]/g, "")
      .slice(0, 14);

    try {
      const providerResponse =
        await platformPayWayCheckoutService.createCheckout({
          businessId,
          environment,
          purchase: {
            req_time: reqTime,
            tran_id: merchantTransactionId,
            amount: amountString,
            currency,
            type: "purchase",
            payment_option: "abapay_khqr",
            lifetime: "15",
          },
        });

      intent.qrString =
        typeof providerResponse.qrString === "string"
          ? providerResponse.qrString
          : null;
      intent.qrImage =
        typeof providerResponse.qrImage === "string"
          ? providerResponse.qrImage
          : null;
      intent.abapayDeeplink =
        typeof providerResponse.abapay_deeplink === "string"
          ? providerResponse.abapay_deeplink
          : null;
      intent.checkoutQrUrl =
        typeof providerResponse.checkout_qr_url === "string"
          ? providerResponse.checkout_qr_url
          : null;
      intent.providerTransactionId =
        typeof providerResponse.transaction_id === "string"
          ? providerResponse.transaction_id
          : null;
      intent.expiresAt = new Date(Date.now() + 15 * 60 * 1000);

      await intent.save();

      return {
        payment: this.toPublicPayment(intent),
        subscription: await subscriptionAccessService.getForBusiness(
          businessId,
        ),
      };
    } catch (error) {
      if (error instanceof PayWayPreflightError) {
        intent.status = "failed";
        await intent.save();
        throw error.originalError;
      }

      throw error;
    }
    } finally {
      await Business.updateOne(
        {
          _id: businessId,
          billingCheckoutLockToken: lockToken,
        },
        {
          $set: {
            billingCheckoutLockToken: null,
            billingCheckoutLockExpiresAt: null,
          },
        },
      );
    }
  }

  async verifyPayment(businessId: string, paymentId: string) {
    const intent: any = await SubscriptionPayment.findOne({
      _id: paymentId,
      businessId,
    });

    if (!intent) {
      throw new AppError("Subscription payment not found.", 404);
    }

    if (intent.subscriptionAppliedAt) {
      return {
        payment: this.toPublicPayment(intent),
        subscription: await subscriptionAccessService.getForBusiness(
          businessId,
        ),
      };
    }

    if (
      intent.status === "failed" ||
      intent.status === "cancelled" ||
      intent.status === "expired"
    ) {
      throw new AppError("This payment can no longer be verified.", 409);
    }

    if (intent.status === "requires_review") {
      return {
        payment: this.toPublicPayment(intent),
        subscription: await subscriptionAccessService.getForBusiness(
          businessId,
        ),
        providerPaymentStatus: "REQUIRES_REVIEW",
      };
    }

    if (intent.status !== "pending" && intent.status !== "succeeded") {
      throw new AppError("This payment cannot be verified right now.", 409);
    }

    if (!intent.merchantTransactionId) {
      throw new AppError("Subscription payment reference is missing.", 409);
    }

    let providerResponse: Awaited<
      ReturnType<typeof platformPayWayTransactionVerificationService.checkTransaction>
    >;

    if (intent.status === "pending") {
      providerResponse =
        await platformPayWayTransactionVerificationService.checkTransaction({
          businessId,
          environment: intent.environment,
          merchantTransactionId: intent.merchantTransactionId,
        });

      const providerData = providerResponse.data;

      if (!providerData) {
        if (intent.expiresAt && intent.expiresAt.getTime() <= Date.now()) {
          intent.status = "expired";
          await intent.save();
        }

        return {
          payment: this.toPublicPayment(intent),
          subscription: await subscriptionAccessService.getForBusiness(
            businessId,
          ),
          providerPaymentStatus: "PENDING",
        };
      }

      if (
        providerData.payment_status !== "APPROVED" ||
        providerData.payment_status_code !== 0
      ) {
        if (intent.expiresAt && intent.expiresAt.getTime() <= Date.now()) {
          intent.status = "expired";
          await intent.save();
        }

        return {
          payment: this.toPublicPayment(intent),
          subscription: await subscriptionAccessService.getForBusiness(
            businessId,
          ),
          providerPaymentStatus: providerData.payment_status,
        };
      }

      const expectedAmount = new Decimal(intent.amount.toString());
      const providerAmount = new Decimal(String(providerData.total_amount));
      const providerPaymentAmount = new Decimal(
        String(providerData.payment_amount),
      );

      if (
        !expectedAmount.isFinite() ||
        !providerAmount.isFinite() ||
        !providerPaymentAmount.isFinite() ||
        !expectedAmount.eq(providerAmount) ||
        !expectedAmount.eq(providerPaymentAmount) ||
        providerData.payment_currency !== intent.currency
      ) {
        intent.status = "requires_review";
        await intent.save();

        throw new AppError(
          "PayWay confirmed payment details that do not match the stored subscription payment.",
          409,
        );
      }

      intent.status = "succeeded";
      intent.providerTransactionId = providerResponse.status.tran_id;
      intent.verifiedAt = new Date();
      await intent.save();
    }

    try {
      await this.applyPaidSubscription(intent);
    } catch (error) {
      throw error;
    }

    const latest: any = await SubscriptionPayment.findById(intent._id).lean();

    return {
      payment: this.toPublicPayment(latest),
      subscription: await subscriptionAccessService.getForBusiness(businessId),
      providerPaymentStatus: "APPROVED",
    };
  }

  private async applyPaidSubscription(intent: any): Promise<void> {
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        const current: any = await SubscriptionPayment.findById(
          intent._id,
        ).session(session);

        if (!current) {
          throw new AppError("Subscription payment not found.", 404);
        }

        if (current.subscriptionAppliedAt) return;

        const plan: any = await SubscriptionPlan.findById(
          current.planId,
        ).session(session);

        if (!plan) {
          throw new AppError(
            "The subscription plan for this payment is no longer available.",
            409,
          );
        }

        const now = new Date();
        const existing: any = await BusinessSubscription.findOne({
          businessId: current.businessId,
        }).session(session);

        if (existing) {
          const samePlan = String(existing.planId) === String(current.planId);
          const activeAndUnexpired =
            existing.status === "active" &&
            (!existing.endsAt || existing.endsAt > now);

          if (samePlan && activeAndUnexpired && existing.endsAt) {
            existing.endsAt = this.addBillingCycle(
              existing.endsAt,
              current.billingCycle,
            );
          } else if (samePlan && activeAndUnexpired && !existing.endsAt) {
            existing.endsAt = this.addBillingCycle(
              now,
              current.billingCycle,
            );
          } else {
            existing.startsAt = now;
            existing.endsAt = this.addBillingCycle(
              now,
              current.billingCycle,
            );
          }

          existing.planId = current.planId;
          existing.status = "active";
          existing.assignedBy = null;
          existing.source = "self-service";
          await existing.save({ session });
        } else {
          await BusinessSubscription.create(
            [
              {
                businessId: current.businessId,
                planId: current.planId,
                status: "active",
                startsAt: now,
                endsAt: this.addBillingCycle(now, current.billingCycle),
                assignedBy: null,
                source: "self-service",
              },
            ],
            { session },
          );
        }

        current.subscriptionAppliedAt = new Date();
        current.subscriptionPeriodEnd =
          existing?.endsAt ??
          this.addBillingCycle(now, current.billingCycle);
        await current.save({ session });
      });
    } finally {
      await session.endSession();
    }
  }

  async cancelPayment(businessId: string, paymentId: string) {
    const intent: any = await SubscriptionPayment.findOne({
      _id: paymentId,
      businessId,
    });

    if (!intent) {
      throw new AppError("Subscription payment not found.", 404);
    }

    if (intent.status === "cancelled") {
      return {
        payment: this.toPublicPayment(intent),
        subscription: await subscriptionAccessService.getForBusiness(
          businessId,
        ),
      };
    }

    if (intent.status !== "pending") {
      throw new AppError(
        "Only pending subscription payments can be cancelled.",
        409,
      );
    }

    if (intent.merchantTransactionId) {
      await platformPayWayCloseTransactionService.closeTransaction({
        businessId,
        environment: intent.environment,
        merchantTransactionId: intent.merchantTransactionId,
      });
    }

    const cancelled: any = await SubscriptionPayment.findOneAndUpdate(
      {
        _id: intent._id,
        businessId,
        status: "pending",
      },
      { $set: { status: "cancelled" } },
      { new: true },
    ).lean();

    if (!cancelled) {
      const latest: any = await SubscriptionPayment.findOne({
        _id: intent._id,
        businessId,
      }).lean();

      if (latest?.status === "cancelled") {
        return {
          payment: this.toPublicPayment(latest),
          subscription: await subscriptionAccessService.getForBusiness(
            businessId,
          ),
        };
      }

      throw new AppError(
        "The subscription payment status changed before it could be cancelled.",
        409,
      );
    }

    return {
      payment: this.toPublicPayment(cancelled),
      subscription: await subscriptionAccessService.getForBusiness(businessId),
    };
  }
}

export default new SubscriptionBillingService();
