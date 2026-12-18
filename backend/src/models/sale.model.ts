import mongoose, { Schema, type Document, type Types } from "mongoose";

export type SaleStatus = "draft" | "completed" | "cancelled";
export type SalesDiscountType = "fixed" | "percentage";
export type SalesCurrency = "USD" | "KHR";
export type SalePaymentMethod =
  | "cash"
  | "bank_transfer"
  | "other"
  | "payway";

export interface SalePaymentSnapshot {
  amount: string;
  method: SalePaymentMethod;
  note: string | null;
  paidAt: Date;
  paidBy: Types.ObjectId | null;
  paymentTransactionId: Types.ObjectId | null;
}
export interface SaleRefundSnapshot { amount: string; reason: string; refundedAt: Date; refundedBy: Types.ObjectId; }


export interface SaleDiscountSnapshot {
  type: SalesDiscountType;
  value: string;
  amount: string;
}

export interface SaleItemDocument {
  productId: Types.ObjectId;
  variantId?: Types.ObjectId | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  quantity: number;
  unitPrice: string;
  lineSubtotal: string;
  discount: SaleDiscountSnapshot | null;
  lineTotal: string;
}

export interface SaleCustomerSnapshot {
  customerId: Types.ObjectId | null;
  customerCode: string | null;
  customerType: "individual" | "business" | null;
  name: string | null;
  companyName: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
}

export interface SaleDocument extends Document {
  businessId: Types.ObjectId;
  invoiceNumber: string | null;
  status: SaleStatus;
  customer: SaleCustomerSnapshot | null;
  items: SaleItemDocument[];
  currency: SalesCurrency;
  subtotal: string;
  discount: SaleDiscountSnapshot | null;
  discountAmount: string;
  grandTotal: string;
  notes: string | null;
  createdBy: Types.ObjectId;
  completedBy: Types.ObjectId | null;
  completedAt: Date | null;
  cancelledBy: Types.ObjectId | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  payments: SalePaymentSnapshot[];
  paymentReservation?: {
    idempotencyKey: string;
    lockToken: string;
    createdAt: Date;
  } | null;
  refundedAmount: string;
  refunds: SaleRefundSnapshot[];
  createdAt: Date;
  updatedAt: Date;
}

const saleDiscountSchema = new Schema<SaleDiscountSnapshot>(
  {
    type: {
      type: String,
      enum: ["fixed", "percentage"],
      required: true,
    },
    value: {
      type: String,
      required: true,
    },
    amount: {
      type: String,
      required: true,
    },
  },
  { _id: false },
);

const saleItemSchema = new Schema<SaleItemDocument>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    variantId: {
      type: Schema.Types.ObjectId,
      ref: "ProductVariant",
      default: null,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
    },
    variantName: {
      type: String,
      default: null,
      trim: true,
    },
    sku: {
      type: String,
      default: null,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "Sale quantity must be a positive integer",
      },
    },
    unitPrice: {
      type: String,
      required: true,
    },
    lineSubtotal: {
      type: String,
      required: true,
    },
    discount: {
      type: saleDiscountSchema,
      default: null,
    },
    lineTotal: {
      type: String,
      required: true,
    },
  },
  { _id: false },
);

const salePaymentSchema = new Schema<SalePaymentSnapshot>(
  {
    amount: { type: String, required: true },
    method: {
      type: String,
      enum: ["cash", "bank_transfer", "other", "payway"],
      required: true,
    },
    note: { type: String, default: null, trim: true, maxlength: 500 },
    paidAt: { type: Date, required: true },
    paidBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      required: function (this: any) {
        return this.method !== "payway";
      },
      validate: {
        validator: function (this: any, value: unknown) {
          return this.method === "payway" ? value == null : value != null;
        },
        message: "Cash and legacy payments require paidBy; PayWay payments must not set paidBy.",
      },
    },
    paymentTransactionId: {
      type: Schema.Types.ObjectId,
      ref: "PaymentTransaction",
      default: null,
      required: function (this: any) {
        return this.method === "payway";
      },
      validate: {
        validator: function (this: any, value: unknown) {
          return this.method === "payway" ? value != null : value == null;
        },
        message: "PayWay payments require a PaymentTransaction reference; other methods must not set one.",
      },
    },
  },
  { _id: false },
);
const saleRefundSchema = new Schema<SaleRefundSnapshot>({
  amount: { type: String, required: true },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  refundedAt: { type: Date, required: true },
  refundedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { _id: false });

const saleCustomerSnapshotSchema = new Schema<SaleCustomerSnapshot>(
  {
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      default: null,
    },
    customerCode: {
      type: String,
      default: null,
    },
    customerType: {
      type: String,
      enum: ["individual", "business", null],
      default: null,
    },
    name: {
      type: String,
      default: null,
    },
    companyName: {
      type: String,
      default: null,
    },
    contactPerson: {
      type: String,
      default: null,
    },
    phone: {
      type: String,
      default: null,
    },
    email: {
      type: String,
      default: null,
    },
    address: {
      type: String,
      default: null,
    },
  },
  { _id: false },
);

const saleSchema = new Schema<SaleDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    invoiceNumber: {
      type: String,
      default: null,
      trim: true,
    },
    status: {
      type: String,
      enum: ["draft", "completed", "cancelled"],
      default: "draft",
      required: true,
    },
    customer: {
      type: saleCustomerSnapshotSchema,
      default: null,
    },
    items: {
      type: [saleItemSchema],
      required: true,
      default: [],
    },
    currency: {
      type: String,
      enum: ["USD", "KHR"],
      required: true,
    },
    subtotal: {
      type: String,
      required: true,
      default: "0",
    },
    discount: {
      type: saleDiscountSchema,
      default: null,
    },
    discountAmount: {
      type: String,
      required: true,
      default: "0",
    },
    grandTotal: {
      type: String,
      required: true,
      default: "0",
    },
    notes: {
      type: String,
      default: null,
      trim: true,
      maxlength: 1000,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    completedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancellationReason: {
      type: String, default: null, trim: true, maxlength: 500,
    },
    payments: { type: [salePaymentSchema], default: [] },
    paymentReservation: {
      idempotencyKey: { type: String, trim: true, default: null },
      lockToken: { type: String, default: null },
      createdAt: { type: Date, default: null },
    },
    refundedAmount: { type: String, required: true, default: "0" },
    refunds: { type: [saleRefundSchema], default: [] },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Business-scoped invoice uniqueness.
// Draft sales do not have invoice numbers.
saleSchema.index(
  { businessId: 1, invoiceNumber: 1 },
  {
    unique: true,
    name: "business_invoice_number_unique",
    partialFilterExpression: {
      invoiceNumber: { $type: "string" },
    },
  },
);

// Business sales listing.
saleSchema.index(
  { businessId: 1, createdAt: -1 },
  { name: "business_sales_created_at" },
);

// Business-scoped status filtering.
saleSchema.index(
  { businessId: 1, status: 1, createdAt: -1 },
  { name: "business_sales_status_created_at" },
);

// Customer sales history.
saleSchema.index(
  { businessId: 1, "customer.customerId": 1, createdAt: -1 },
  { name: "business_sales_customer_history" },
);

const Sale =
  mongoose.models.Sale ||
  mongoose.model<SaleDocument>("Sale", saleSchema);

export default Sale;
