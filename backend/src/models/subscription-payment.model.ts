import mongoose, { Schema, type Document } from "mongoose";

export type SubscriptionPaymentStatus =
  | "pending"
  | "succeeded"
  | "failed"
  | "expired"
  | "cancelled"
  | "requires_review";

export interface SubscriptionPaymentDocument extends Document {
  businessId: mongoose.Types.ObjectId;
  planId: mongoose.Types.ObjectId;
  planName: string;
  billingCycle: "monthly" | "yearly";
  amount: mongoose.Types.Decimal128;
  currency: "USD" | "KHR";
  environment: "sandbox" | "production";

  status: SubscriptionPaymentStatus;
  idempotencyKey: string;
  merchantTransactionId: string;
  providerTransactionId: string | null;

  qrString: string | null;
  qrImage: string | null;
  abapayDeeplink: string | null;
  checkoutQrUrl: string | null;

  expiresAt: Date | null;
  verifiedAt: Date | null;
  subscriptionAppliedAt: Date | null;
  subscriptionPeriodEnd: Date | null;

  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionPaymentSchema = new Schema<SubscriptionPaymentDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      immutable: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: "SubscriptionPlan",
      required: true,
      immutable: true,
    },
    planName: {
      type: String,
      required: true,
      trim: true,
    },
    billingCycle: {
      type: String,
      enum: ["monthly", "yearly"],
      required: true,
      immutable: true,
    },
    amount: {
      type: Schema.Types.Decimal128,
      required: true,
      immutable: true,
      validate: {
        validator: (value: mongoose.Types.Decimal128) => {
          const amount = Number(value.toString());
          return Number.isFinite(amount) && amount > 0;
        },
        message: "Subscription payment amount must be greater than zero",
      },
    },
    currency: {
      type: String,
      enum: ["USD", "KHR"],
      required: true,
      immutable: true,
    },
    environment: {
      type: String,
      enum: ["sandbox", "production"],
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "succeeded",
        "failed",
        "expired",
        "cancelled",
        "requires_review",
      ],
      default: "pending",
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
    },
    merchantTransactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    providerTransactionId: {
      type: String,
      default: null,
    },
    qrString: {
      type: String,
      default: null,
    },
    qrImage: {
      type: String,
      default: null,
    },
    abapayDeeplink: {
      type: String,
      default: null,
    },
    checkoutQrUrl: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    subscriptionAppliedAt: {
      type: Date,
      default: null,
    },
    subscriptionPeriodEnd: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

subscriptionPaymentSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, name: "unique_subscription_payment_idempotency" },
);

subscriptionPaymentSchema.index(
  { businessId: 1, createdAt: -1 },
  { name: "subscription_payments_by_business" },
);

subscriptionPaymentSchema.index(
  { status: 1, expiresAt: 1 },
  { name: "subscription_payment_status_expiry" },
);

const SubscriptionPayment =
  mongoose.models.SubscriptionPayment ||
  mongoose.model<SubscriptionPaymentDocument>(
    "SubscriptionPayment",
    subscriptionPaymentSchema,
  );

export default SubscriptionPayment;
