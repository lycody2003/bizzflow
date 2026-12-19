import mongoose, { Schema, type Document, type Types } from "mongoose";

export type RegistrationRequestType = "new_business" | "staff_join";

export type RegistrationRequestStatus =
  | "pending_email"
  | "pending_approval"
  | "approved"
  | "rejected";

export interface RegistrationRequestDocument extends Document {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  requestType: RegistrationRequestType;
  businessName: string | null;
  businessId: Types.ObjectId | null;
  requestedRoleId: Types.ObjectId | null;
  status: RegistrationRequestStatus;
  emailVerifiedAt: Date | null;
  otpHash: string | null;
  otpExpiresAt: Date | null;
  otpAttempts: number;
  reviewedByType: "superadmin" | "owner" | null;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  approvedUserId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const registrationRequestSchema = new Schema<RegistrationRequestDocument>(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    requestType: {
      type: String,
      enum: ["new_business", "staff_join"],
      required: true,
    },
    businessName: {
      type: String,
      trim: true,
      maxlength: 150,
      default: null,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      default: null,
    },
    requestedRoleId: {
      type: Schema.Types.ObjectId,
      ref: "BusinessRole",
      default: null,
    },
    status: {
      type: String,
      enum: ["pending_email", "pending_approval", "approved", "rejected"],
      default: "pending_email",
      required: true,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    otpHash: {
      type: String,
      default: null,
      select: false,
    },
    otpExpiresAt: {
      type: Date,
      default: null,
    },
    otpAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    reviewedByType: {
      type: String,
      enum: ["superadmin", "owner", null],
      default: null,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    approvedUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

registrationRequestSchema.index(
  { email: 1, status: 1 },
  { name: "registration_requests_email_status" },
);

registrationRequestSchema.index(
  { status: 1, requestType: 1, createdAt: -1 },
  { name: "registration_requests_review_queue" },
);

registrationRequestSchema.index(
  { businessId: 1, status: 1, createdAt: -1 },
  { name: "registration_requests_business_queue" },
);

registrationRequestSchema.set("toJSON", {
  transform: (_document, returnedObject) => {
    const { passwordHash, otpHash, ...safeObject } = returnedObject;

    return safeObject;
  },
});

const RegistrationRequest =
  mongoose.models.RegistrationRequest ||
  mongoose.model<RegistrationRequestDocument>(
    "RegistrationRequest",
    registrationRequestSchema,
  );

export default RegistrationRequest;
