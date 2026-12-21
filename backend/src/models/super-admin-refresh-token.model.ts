import mongoose, { Schema, type Document } from "mongoose";

export interface SuperAdminRefreshTokenDocument extends Document {
  adminId: mongoose.Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  tokenVersion: number;
  revokedAt?: Date | null;
  replacedByTokenHash?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const superAdminRefreshTokenSchema =
  new Schema<SuperAdminRefreshTokenDocument>(
    {
      adminId: {
        type: Schema.Types.ObjectId,
        ref: "SuperAdmin",
        required: true,
        index: true,
      },
      tokenHash: {
        type: String,
        required: true,
        unique: true,
        select: false,
      },
      expiresAt: {
        type: Date,
        required: true,
        index: { expires: 0 },
      },
      tokenVersion: {
        type: Number,
        default: 0,
        min: 0,
      },
      revokedAt: {
        type: Date,
        default: null,
      },
      replacedByTokenHash: {
        type: String,
        default: null,
        select: false,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  );

const SuperAdminRefreshToken =
  mongoose.models.SuperAdminRefreshToken ||
  mongoose.model<SuperAdminRefreshTokenDocument>(
    "SuperAdminRefreshToken",
    superAdminRefreshTokenSchema,
  );

export default SuperAdminRefreshToken;
