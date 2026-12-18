import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface BusinessRoleDocument extends Document {
  businessId: Types.ObjectId;
  name: string;
  nameKey: string;
  description: string;
  permissions: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const businessRoleSchema = new Schema<BusinessRoleDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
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
      maxlength: 250,
      default: "",
    },
    permissions: {
      type: [String],
      default: [],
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

// Role names are unique within one business, ignoring letter casing.
businessRoleSchema.index(
  { businessId: 1, nameKey: 1 },
  { unique: true },
);

businessRoleSchema.index({ businessId: 1, isActive: 1 });

const BusinessRole =
  mongoose.models.BusinessRole ||
  mongoose.model<BusinessRoleDocument>(
    "BusinessRole",
    businessRoleSchema,
  );

export default BusinessRole;
