import mongoose, { Schema, type Document } from "mongoose";

export type BusinessSubscriptionStatus = "active" | "inactive";

export interface BusinessSubscriptionDocument extends Document {
  businessId: mongoose.Types.ObjectId;
  planId: mongoose.Types.ObjectId;
  status: BusinessSubscriptionStatus;
  startsAt: Date;
  endsAt: Date | null;
  notes: string | null;
  assignedBy: mongoose.Types.ObjectId | null;
  source: "superadmin" | "self-service";
  createdAt: Date;
  updatedAt: Date;
}

const businessSubscriptionSchema =
  new Schema<BusinessSubscriptionDocument>(
    {
      businessId: {
        type: Schema.Types.ObjectId,
        ref: "Business",
        required: true,
        unique: true,
      },
      planId: {
        type: Schema.Types.ObjectId,
        ref: "SubscriptionPlan",
        required: true,
        index: true,
      },
      status: {
        type: String,
        enum: ["active", "inactive"],
        default: "active",
      },
      startsAt: {
        type: Date,
        required: true,
        default: Date.now,
      },
      endsAt: {
        type: Date,
        default: null,
      },
      notes: {
        type: String,
        trim: true,
        maxlength: 500,
        default: null,
      },
      assignedBy: {
        type: Schema.Types.ObjectId,
        ref: "SuperAdmin",
        default: null,
      },
      source: {
        type: String,
        enum: ["superadmin", "self-service"],
        default: "superadmin",
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

const BusinessSubscription =
  mongoose.models.BusinessSubscription ||
  mongoose.model<BusinessSubscriptionDocument>(
    "BusinessSubscription",
    businessSubscriptionSchema,
  );

export default BusinessSubscription;
