import mongoose, { Schema, type Document, type Types } from "mongoose";

export type PurchaseStatus = "draft" | "completed" | "cancelled";
export type PurchaseCurrency = "USD" | "KHR";
export type PurchaseDiscountType = "fixed" | "percentage";
export type PurchasePaymentMethod = "cash" | "bank_transfer" | "other";

export interface PurchaseSupplierSnapshot {
  name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
}

export interface PurchaseDiscountSnapshot {
  type: PurchaseDiscountType;
  value: string;
  amount: string;
}

export interface PurchaseItemDocument {
  productId: Types.ObjectId;
  variantId?: Types.ObjectId | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  quantity: number;
  unitCost: string;
  lineSubtotal: string;
  lineTotal: string;
}

export interface PurchasePaymentSnapshot {
  amount: string;
  method: PurchasePaymentMethod;
  note: string | null;
  paidAt: Date;
  paidBy: Types.ObjectId;
}

export interface PurchaseDocument extends Document {
  businessId: Types.ObjectId;
  purchaseNumber: string | null;
  status: PurchaseStatus;
  supplier: PurchaseSupplierSnapshot | null;
  supplierInvoiceNumber: string | null;
  items: PurchaseItemDocument[];
  currency: PurchaseCurrency;
  subtotal: string;
  discount: PurchaseDiscountSnapshot | null;
  discountAmount: string;
  grandTotal: string;
  notes: string | null;
  payments: PurchasePaymentSnapshot[];
  createdBy: Types.ObjectId;
  receivedBy: Types.ObjectId | null;
  receivedAt: Date | null;
  cancelledBy: Types.ObjectId | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const purchaseSupplierSchema = new Schema<PurchaseSupplierSnapshot>(
  {
    name: { type: String, trim: true, default: null, maxlength: 150 },
    phone: { type: String, trim: true, default: null, maxlength: 30 },
    email: { type: String, trim: true, default: null, maxlength: 150 },
    address: { type: String, trim: true, default: null, maxlength: 500 },
  },
  { _id: false },
);

const purchaseDiscountSchema = new Schema<PurchaseDiscountSnapshot>(
  {
    type: {
      type: String,
      enum: ["fixed", "percentage"],
      required: true,
    },
    value: { type: String, required: true },
    amount: { type: String, required: true },
  },
  { _id: false },
);

const purchaseItemSchema = new Schema<PurchaseItemDocument>(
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
    productName: { type: String, required: true, trim: true },
    variantName: { type: String, default: null, trim: true },
    sku: { type: String, default: null, trim: true },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value),
        message: "Purchase quantity must be a positive integer",
      },
    },
    unitCost: { type: String, required: true },
    lineSubtotal: { type: String, required: true },
    lineTotal: { type: String, required: true },
  },
  { _id: false },
);

const purchasePaymentSchema = new Schema<PurchasePaymentSnapshot>(
  {
    amount: { type: String, required: true },
    method: {
      type: String,
      enum: ["cash", "bank_transfer", "other"],
      required: true,
    },
    note: { type: String, default: null, trim: true, maxlength: 500 },
    paidAt: { type: Date, required: true },
    paidBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { _id: false },
);

const purchaseSchema = new Schema<PurchaseDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    purchaseNumber: {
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
    supplier: {
      type: purchaseSupplierSchema,
      default: null,
    },
    supplierInvoiceNumber: {
      type: String,
      default: null,
      trim: true,
      maxlength: 100,
    },
    items: {
      type: [purchaseItemSchema],
      required: true,
      default: [],
    },
    currency: {
      type: String,
      enum: ["USD", "KHR"],
      required: true,
    },
    subtotal: { type: String, required: true, default: "0" },
    discount: {
      type: purchaseDiscountSchema,
      default: null,
    },
    discountAmount: { type: String, required: true, default: "0" },
    grandTotal: { type: String, required: true, default: "0" },
    notes: {
      type: String,
      default: null,
      trim: true,
      maxlength: 1000,
    },
    payments: {
      type: [purchasePaymentSchema],
      default: [],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    receivedAt: { type: Date, default: null },
    cancelledBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    cancelledAt: { type: Date, default: null },
    cancellationReason: {
      type: String,
      default: null,
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

purchaseSchema.index(
  { businessId: 1, purchaseNumber: 1 },
  {
    unique: true,
    name: "purchase_business_number_unique",
    partialFilterExpression: {
      purchaseNumber: { $type: "string" },
    },
  },
);

purchaseSchema.index(
  { businessId: 1, createdAt: -1 },
  { name: "purchase_business_created_at" },
);

purchaseSchema.index(
  { businessId: 1, status: 1, createdAt: -1 },
  { name: "purchase_business_status_created_at" },
);

const Purchase =
  mongoose.models.Purchase ||
  mongoose.model<PurchaseDocument>("Purchase", purchaseSchema);

export default Purchase;
