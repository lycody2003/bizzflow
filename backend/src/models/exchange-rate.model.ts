import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface ExchangeRateDocument extends Document {
  businessId: Types.ObjectId;
  baseCurrency: "USD";
  targetCurrency: "KHR";
  rate: mongoose.Types.Decimal128;
  effectiveAt: Date;
  provider: "manual";
  createdBy: Types.ObjectId;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const exchangeRateSchema = new Schema<ExchangeRateDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    baseCurrency: {
      type: String,
      enum: ["USD"],
      default: "USD",
      required: true,
    },
    targetCurrency: {
      type: String,
      enum: ["KHR"],
      default: "KHR",
      required: true,
    },
    rate: {
      type: Schema.Types.Decimal128,
      required: true,
    },
    effectiveAt: {
      type: Date,
      required: true,
    },
    provider: {
      type: String,
      enum: ["manual"],
      default: "manual",
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

exchangeRateSchema.index(
  { businessId: 1, baseCurrency: 1, targetCurrency: 1, effectiveAt: -1 },
  { name: "business_exchange_rate_history" },
);

exchangeRateSchema.index(
  { businessId: 1, baseCurrency: 1, targetCurrency: 1, effectiveAt: 1 },
  { unique: true, name: "business_exchange_rate_effective_unique" },
);

const ExchangeRate =
  mongoose.models.ExchangeRate ||
  mongoose.model<ExchangeRateDocument>("ExchangeRate", exchangeRateSchema);

export default ExchangeRate;
