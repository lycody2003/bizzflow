import mongoose, { Schema, type Document, type Types } from "mongoose";

export type CustomerType = "individual" | "business";

export interface CustomerDocument extends Document {
  businessId: Types.ObjectId;
  customerCode: string;
  customerType: CustomerType;
  name: string | null;
  companyName: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<CustomerDocument>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    customerCode: {
      type: String,
      required: true,
      trim: true,
    },
    customerType: {
      type: String,
      enum: ["individual", "business"],
      required: true,
    },
    name: {
      type: String,
      trim: true,
      default: null,
      required: function () {
        return this.customerType === "individual";
      },
    },
    companyName: {
      type: String,
      trim: true,
      default: null,
      required: function () {
        return this.customerType === "business";
      },
    },
    contactPerson: {
      type: String,
      trim: true,
      default: null,
    },
    phone: {
      type: String,
      trim: true,
      default: null,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    address: {
      type: String,
      trim: true,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: null,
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

customerSchema.index(
  { businessId: 1, customerCode: 1 },
  { unique: true, name: "business_customer_code_unique" },
);

customerSchema.index(
  { businessId: 1, customerType: 1, isActive: 1 },
  { name: "business_customer_type_status" },
);

const Customer =
  mongoose.models.Customer ||
  mongoose.model<CustomerDocument>("Customer", customerSchema);

export default Customer;
