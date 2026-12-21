import mongoose, { Schema, type Document } from "mongoose";

export interface SuperAdminDocument extends Document {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  tokenVersion: number;
  status: "active" | "inactive";
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const superAdminSchema = new Schema<SuperAdminDocument>(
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
      unique: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

superAdminSchema.set("toJSON", {
  transform: (_document, returnedObject) => {
    const { passwordHash, ...safeObject } = returnedObject;
    return safeObject;
  },
});

const SuperAdmin =
  mongoose.models.SuperAdmin ||
  mongoose.model<SuperAdminDocument>("SuperAdmin", superAdminSchema);

export default SuperAdmin;
