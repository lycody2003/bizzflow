import mongoose, { Schema, type Document } from "mongoose";

export type SubscriptionPlanCurrency = "USD" | "KHR";
export type SubscriptionBillingCycle = "monthly" | "yearly";

export interface SubscriptionPlanDocument extends Document {
  name: string;
  nameKey: string;
  description: string;
  price: number;
  currency: SubscriptionPlanCurrency;
  billingCycle: SubscriptionBillingCycle;
  modules: string[];
  staffLimit: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const subscriptionPlanSchema = new Schema<SubscriptionPlanDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    nameKey: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    price: {
      type: Number,
      required: true,
      min: 0,
      max: 1_000_000,
    },
    currency: {
      type: String,
      enum: ["USD", "KHR"],
      default: "USD",
    },
    billingCycle: {
      type: String,
      enum: ["monthly", "yearly"],
      default: "monthly",
    },
    modules: {
      type: [String],
      default: [],
    },
    staffLimit: {
      type: Number,
      default: null,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

subscriptionPlanSchema.index({ nameKey: 1 }, { unique: true });
subscriptionPlanSchema.index({ isActive: 1 });

const SubscriptionPlan =
  mongoose.models.SubscriptionPlan ||
  mongoose.model<SubscriptionPlanDocument>(
    "SubscriptionPlan",
    subscriptionPlanSchema,
  );

export default SubscriptionPlan;
