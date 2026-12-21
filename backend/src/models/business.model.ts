
import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface BusinessDocument extends Document {
  name: string;
  logoUrl: string | null;
  logoPublicId: string | null;
  ownerId: Types.ObjectId;
  status: "active" | "inactive";
  billingCheckoutLockToken?: string | null;
  billingCheckoutLockExpiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<BusinessDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },

    logoUrl: {
      type: String,
      default: null,
    },

    logoPublicId: {
      type: String,
      default: null,
    },

    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },

    // Internal, short-lived lease used to serialize subscription checkout
    // attempts for a business. Never returned in public business responses.
    billingCheckoutLockToken: {
      type: String,
      default: null,
    },

    billingCheckoutLockExpiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

businessSchema.index({ ownerId: 1 }, { unique: true });

const Business =
  mongoose.models.Business ||
  mongoose.model<BusinessDocument>("Business", businessSchema);

export default Business;
