import mongoose, {
  Schema,
  type Document,
  type Types,
} from "mongoose";

export type PaymentProvider = "payway";

export type PaymentTransactionStatus =
  | "pending"
  | "succeeded"
  | "failed"
  | "expired"
  | "cancelled";

export type SaleCompletionStatus =
  | "pending"
  | "completed"
  | "requires_review";

export type PaymentCurrency = "USD" | "KHR";

export interface PaymentTransactionDocument extends Document {
  businessId: Types.ObjectId;
  saleId: Types.ObjectId;

  provider: PaymentProvider;
  amount: mongoose.Types.Decimal128;
  currency: PaymentCurrency;

  status: PaymentTransactionStatus;
  saleCompletionStatus: SaleCompletionStatus;

  idempotencyKey: string;
  merchantTransactionId?: string | null;
  qrString?: string | null;
  qrImage?: string | null;
  abapayDeeplink?: string | null;
  checkoutQrUrl?: string | null;
  providerTransactionId?: string | null;

  expiresAt?: Date | null;
  verifiedAt?: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

const paymentTransactionSchema =
  new Schema<PaymentTransactionDocument>(
    {
      businessId: {
        type: Schema.Types.ObjectId,
        ref: "Business",
        required: true,
        immutable: true,
      },

      saleId: {
        type: Schema.Types.ObjectId,
        ref: "Sale",
        required: true,
        immutable: true,
      },

      provider: {
        type: String,
        enum: ["payway"],
        required: true,
        immutable: true,
      },

      amount: {
        type: Schema.Types.Decimal128,
        required: true,
        immutable: true,
        validate: {
          validator: (value: mongoose.Types.Decimal128) =>
            Number.isFinite(Number(value.toString())) &&
            Number(value.toString()) > 0,
          message: "Payment amount must be greater than zero",
        },
      },

      currency: {
        type: String,
        enum: ["USD", "KHR"],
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
        ],
        default: "pending",
        required: true,
      },

      saleCompletionStatus: {
        type: String,
        enum: [
          "pending",
          "completed",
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
        trim: true,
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
        trim: true,
        default: null,
      },

      checkoutQrUrl: {
        type: String,
        trim: true,
        default: null,
      },

      providerTransactionId: {
        type: String,
        trim: true,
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
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

// Prevent duplicate payment attempts for the same
// idempotency key within one business.
paymentTransactionSchema.index(
  {
    businessId: 1,
    idempotencyKey: 1,
  },
  {
    unique: true,
    name: "unique_business_idempotency_key",
  },
);

// Prevent the same provider transaction from being
// associated with multiple records within one business.
paymentTransactionSchema.index(
  {
    businessId: 1,
    provider: 1,
    providerTransactionId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      providerTransactionId: { $type: "string" },
    },
    name: "unique_business_provider_transaction",
  },
);

// Prevent duplicate merchant transaction IDs within one business.
paymentTransactionSchema.index(
  {
    businessId: 1,
    provider: 1,
    merchantTransactionId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      merchantTransactionId: { $type: "string" },
    },
    name: "unique_business_merchant_transaction",
  },
);

// Support payment history queries for a sale.
paymentTransactionSchema.index(
  {
    businessId: 1,
    saleId: 1,
    createdAt: -1,
  },
  {
    name: "payment_history_by_sale",
  },
);

// Support pending and expired payment queries.
paymentTransactionSchema.index(
  {
    status: 1,
    expiresAt: 1,
  },
  {
    name: "payment_status_expiration",
  },
);

const PaymentTransaction =
  mongoose.models.PaymentTransaction ||
  mongoose.model<PaymentTransactionDocument>(
    "PaymentTransaction",
    paymentTransactionSchema,
  );

export default PaymentTransaction;
