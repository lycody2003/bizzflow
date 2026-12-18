import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface InvoiceCounterDocument extends Document {
  businessId: Types.ObjectId;
  sequence: number;
  createdAt: Date;
  updatedAt: Date;
}

const invoiceCounterSchema = new Schema<InvoiceCounterDocument>(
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
        message: "Invoice sequence must be a non-negative integer",
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

invoiceCounterSchema.index(
  { businessId: 1 },
  { unique: true, name: "business_invoice_counter_unique" },
);

const InvoiceCounter =
  mongoose.models.InvoiceCounter ||
  mongoose.model<InvoiceCounterDocument>(
    "InvoiceCounter",
    invoiceCounterSchema,
  );

export default InvoiceCounter;
