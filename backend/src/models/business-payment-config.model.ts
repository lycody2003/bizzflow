import mongoose, {
  Schema,
  type Document,
  type Types,
} from "mongoose";

export type PaymentConfigProvider = "payway";
export type PaymentConfigEnvironment = "sandbox" | "production";
export type PaymentConfigStatus = "active" | "disabled";

export interface BusinessPaymentConfigDocument extends Document {
  businessId: Types.ObjectId;
  provider: PaymentConfigProvider;
  environment: PaymentConfigEnvironment;
  merchantId: string;
  encryptedApiKey: string;
  status: PaymentConfigStatus;
  createdAt: Date;
  updatedAt: Date;
}

const businessPaymentConfigSchema =
  new Schema<BusinessPaymentConfigDocument>(
    {
      businessId: {
        type: Schema.Types.ObjectId,
        ref: "Business",
        required: true,
        immutable: true,
      },

      provider: {
        type: String,
        enum: ["payway"],
        required: true,
        immutable: true,
      },

      environment: {
        type: String,
        enum: ["sandbox", "production"],
        required: true,
        immutable: true,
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

businessPaymentConfigSchema.index(
  {
    businessId: 1,
    provider: 1,
    environment: 1,
  },
  {
    unique: true,
    name: "unique_business_payment_provider_environment",
  },
);

const BusinessPaymentConfig =
  mongoose.models.BusinessPaymentConfig ||
  mongoose.model<BusinessPaymentConfigDocument>(
    "BusinessPaymentConfig",
    businessPaymentConfigSchema,
  );

export default BusinessPaymentConfig;
