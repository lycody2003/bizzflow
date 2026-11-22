import mongoose, { Schema, type Document, type Types } from "mongoose";

export interface CustomerCodeCounterDocument extends Document {
  businessId: Types.ObjectId;
  sequence: number;
  createdAt: Date;
  updatedAt: Date;
}

const customerCodeCounterSchema =
  new Schema<CustomerCodeCounterDocument>(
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
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

customerCodeCounterSchema.index(
  { businessId: 1 },
  { unique: true, name: "business_customer_counter_unique" },
);

const CustomerCodeCounter =
  mongoose.models.CustomerCodeCounter ||
  mongoose.model<CustomerCodeCounterDocument>(
    "CustomerCodeCounter",
    customerCodeCounterSchema,
  );

export default CustomerCodeCounter;
