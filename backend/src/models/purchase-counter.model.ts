import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface PurchaseCounterDocument extends Document {
  businessId: Types.ObjectId;
  sequence: number;
  createdAt: Date;
  updatedAt: Date;
}

const purchaseCounterSchema = new Schema<PurchaseCounterDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    sequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "Purchase sequence must be a non-negative integer",
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

purchaseCounterSchema.index(
  { businessId: 1 },
  { unique: true, name: "purchase_business_counter_unique" },
);

const PurchaseCounter =
  mongoose.models.PurchaseCounter ||
  mongoose.model<PurchaseCounterDocument>(
    "PurchaseCounter",
    purchaseCounterSchema,
  );

export default PurchaseCounter;
