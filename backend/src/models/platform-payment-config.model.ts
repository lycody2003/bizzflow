import mongoose, { Schema, type Document } from "mongoose";

export type PlatformPaymentEnvironment = "sandbox" | "production";
export type PlatformPaymentConfigStatus = "active" | "disabled";

export interface PlatformPaymentConfigDocument extends Document {
  provider: "payway";
  environment: PlatformPaymentEnvironment;
  merchantId: string;
  encryptedApiKey: string;
  status: PlatformPaymentConfigStatus;
  createdAt: Date;
  updatedAt: Date;
}

const platformPaymentConfigSchema =
  new Schema<PlatformPaymentConfigDocument>(
    {
      provider: {
        type: String,
        enum: ["payway"],
        default: "payway",
        immutable: true,
      },
      environment: {
        type: String,
        enum: ["sandbox", "production"],
        required: true,
      },
      merchantId: {
        type: String,
        required: true,
        trim: true,
        maxlength: 30,
      },
      encryptedApiKey: {
        type: String,
        required: true,
        select: false,
      },
      status: {
        type: String,
        enum: ["active", "disabled"],
        default: "disabled",
        required: true,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

platformPaymentConfigSchema.index(
  { provider: 1, environment: 1 },
  { unique: true, name: "unique_platform_payment_provider_environment" },
);

const PlatformPaymentConfig =
  mongoose.models.PlatformPaymentConfig ||
  mongoose.model<PlatformPaymentConfigDocument>(
    "PlatformPaymentConfig",
    platformPaymentConfigSchema,
  );

export default PlatformPaymentConfig;
