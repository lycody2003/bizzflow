import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface CurrencySettingsDocument extends Document {
  businessId: Types.ObjectId;
  baseCurrency: "USD";
  supportedCurrencies: ("USD" | "KHR")[];
  timezone: string;
  khrRounding: "nearest_integer";
  createdAt: Date;
  updatedAt: Date;
}

const currencySettingsSchema = new Schema<CurrencySettingsDocument>(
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
    supportedCurrencies: {
      type: [String],
      enum: ["USD", "KHR"],
      default: ["USD", "KHR"],
      required: true,
    },
    timezone: {
      type: String,
      default: "Asia/Phnom_Penh",
      required: true,
    },
    khrRounding: {
      type: String,
      enum: ["nearest_integer"],
      default: "nearest_integer",
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

currencySettingsSchema.index(
  { businessId: 1 },
  { unique: true, name: "business_currency_settings_unique" },
);

const CurrencySettings =
  mongoose.models.CurrencySettings ||
  mongoose.model<CurrencySettingsDocument>(
    "CurrencySettings",
    currencySettingsSchema,
  );

export default CurrencySettings;
