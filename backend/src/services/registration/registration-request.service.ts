import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";

import configEnv from "@configs/env";
import Business from "@models/business.model";
import BusinessRole from "@models/business-role.model";
import CustomerCodeCounter from "@models/customer-code-counter.model";
import RegistrationRequest, {
  type RegistrationRequestType,
} from "@models/registration-request.model";
import User from "@models/user.model";
import AppError from "@shared-errors/app.error";
import passwordService from "@services/auth/password.service";
import emailService from "@services/email/email.service";
import subscriptionAccessService from "@services/subscriptions/subscription-access.service";

const OTP_TTL_MINUTES = 10;
const OTP_TTL_MS = OTP_TTL_MINUTES * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

interface StartRegistrationInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  requestType?: "new_business" | "staff_join";
  businessName?: string | null;
  businessId?: string | null;
  requestedRoleId?: string | null;
}

interface RegistrationListQuery {
  status?: string;
  requestType?: string;
  search?: string;
  page?: number;
  limit?: number;
}

type ReviewerType = "owner" | "superadmin";

class RegistrationRequestService {
  private hashOtp(email: string, otp: string): string {
    return createHmac("sha256", configEnv.JWT_ACCESS_SECRET)
      .update(`${email}:${otp}`)
      .digest("hex");
  }

  private otpMatches(expectedHash: string | null, candidateHash: string): boolean {
    if (!expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash)) {
      return false;
    }

    return timingSafeEqual(
      Buffer.from(expectedHash, "hex"),
      Buffer.from(candidateHash, "hex"),
    );
  }

  private pagination(query: RegistrationListQuery) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));

    return { page, limit, skip: (page - 1) * limit };
  }

  private buildSearchFilter(search: string | undefined) {
    const value = (search ?? "").trim();

    if (!value) return {};

    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");

    return {
      $or: [
        { firstName: regex },
        { lastName: regex },
        { email: regex },
        { businessName: regex },
      ],
    };
  }

  private toPublicRequest(
    request: any,
    business?: any | null,
    role?: any | null,
  ) {
    const resolvedBusiness = business ?? null;
    const resolvedRole = role ?? null;

    return {
      id: String(request._id),
      firstName: request.firstName,
      lastName: request.lastName,
      email: request.email,
      requestType: request.requestType,
      status: request.status,
      businessName:
        request.businessName || resolvedBusiness?.name || null,
      business: resolvedBusiness
        ? {
            id: String(resolvedBusiness._id),
            name: resolvedBusiness.name,
          }
        : null,
      requestedRole: resolvedRole
        ? {
            id: String(resolvedRole._id),
            name: resolvedRole.name,
            description: resolvedRole.description || "",
          }
        : null,
      emailVerifiedAt: request.emailVerifiedAt ?? null,
      reviewedByType: request.reviewedByType ?? null,
      reviewedAt: request.reviewedAt ?? null,
      rejectionReason: request.rejectionReason ?? null,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
    };
  }

  private async enrichRequests(requests: any[]) {
    const businessIds = [
      ...new Set(
        requests
          .map(request => request.businessId)
          .filter(Boolean)
          .map((id: any) => String(id)),
      ),
    ];
    const roleIds = [
      ...new Set(
        requests
          .map(request => request.requestedRoleId)
          .filter(Boolean)
          .map((id: any) => String(id)),
      ),
    ];

    const [businesses, roles] = await Promise.all([
      businessIds.length
        ? Business.find({ _id: { $in: businessIds } })
            .select("name status")
            .lean()
        : Promise.resolve([]),
      roleIds.length
        ? BusinessRole.find({ _id: { $in: roleIds } })
            .select("name description")
            .lean()
        : Promise.resolve([]),
    ]);

    const businessMap = new Map(
      (businesses as any[]).map(business => [String(business._id), business]),
    );
    const roleMap = new Map(
      (roles as any[]).map(role => [String(role._id), role]),
    );

    return requests.map(request =>
      this.toPublicRequest(
        request,
        request.businessId
          ? businessMap.get(String(request.businessId))
          : null,
        request.requestedRoleId
          ? roleMap.get(String(request.requestedRoleId))
          : null,
      ),
    );
  }

  private assertOwner(ownerId: string, businessId: string): Promise<any> {
    return Business.findOne({
      _id: businessId,
      ownerId,
      status: "active",
    })
      .select("_id name ownerId")
      .lean()
      .then(business => {
        if (!business) {
          throw new AppError("Business not found.", 404);
        }

        return business;
      });
  }

  async getBusinessRegistrationInfo(businessId: string) {
    const business: any = await Business.findOne({
      _id: businessId,
      status: "active",
    })
      .select("name")
      .lean();

    if (!business) {
      throw new AppError("This business registration link is no longer valid.", 404);
    }

    const roles = await BusinessRole.find({
      businessId,
      isActive: true,
    })
      .select("name description")
      .sort({ name: 1 })
      .lean();

    return {
      id: String(business._id),
      name: business.name,
      roles: (roles as any[]).map(role => ({
        id: String(role._id),
        name: role.name,
        description: role.description || "",
      })),
    };
  }

  async startRegistration(input: StartRegistrationInput) {
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    const email = input.email.trim().toLowerCase();
    const requestType: RegistrationRequestType =
      input.requestType ?? "new_business";

    const existingUser = await User.findOne({ email }).select("_id").lean();

    if (existingUser) {
      throw new AppError("Email is already registered", 409);
    }

    const alreadyPending = await RegistrationRequest.findOne({
      email,
      status: "pending_approval",
    })
      .select("_id")
      .lean();

    if (alreadyPending) {
      throw new AppError(
        "This email already has a registration awaiting approval.",
        409,
      );
    }

    let businessName: string | null = null;
    let businessId: string | null = null;
    let requestedRoleId: string | null = null;

    if (requestType === "new_business") {
      businessName = (input.businessName ?? "").trim();

      if (businessName.length < 2) {
        throw new AppError("Business name is required.", 422);
      }
    } else {
      if (!input.businessId || !mongoose.isValidObjectId(input.businessId)) {
        throw new AppError(
          "A valid business is required to join a business.",
          422,
        );
      }

      if (
        !input.requestedRoleId ||
        !mongoose.isValidObjectId(input.requestedRoleId)
      ) {
        throw new AppError("Please choose a role to request.", 422);
      }

      const business: any = await Business.findOne({
        _id: input.businessId,
        status: "active",
      })
        .select("_id name")
        .lean();

      if (!business) {
        throw new AppError(
          "This business registration link is no longer valid.",
          404,
        );
      }

      const role: any = await BusinessRole.findOne({
        _id: input.requestedRoleId,
        businessId: business._id,
        isActive: true,
      })
        .select("_id")
        .lean();

      if (!role) {
        throw new AppError(
          "The selected role is no longer available for this business.",
          400,
        );
      }

      businessId = String(business._id);
      businessName = business.name;
      requestedRoleId = String(role._id);
    }

    // A fresh registration replaces an older, not-yet-verified attempt.
    await RegistrationRequest.deleteMany({
      email,
      status: "pending_email",
    });

    const passwordHash = await passwordService.hashPassword(input.password);
    const otp = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);

    const request = await RegistrationRequest.create({
      firstName,
      lastName,
      email,
      passwordHash,
      requestType,
      businessName,
      businessId,
      requestedRoleId,
      status: "pending_email",
      otpHash: this.hashOtp(email, otp),
      otpExpiresAt,
      otpAttempts: 0,
    });

    try {
      await emailService.sendRegistrationOtp({
        to: email,
        firstName,
        otp,
        expiresInMinutes: OTP_TTL_MINUTES,
      });
    } catch (error) {
      await RegistrationRequest.deleteOne({ _id: request._id });
      console.error("[Registration OTP email failed]:", error);
      throw new AppError(
        "Unable to send the verification email. Please try again shortly.",
        502,
      );
    }

    return {
      email,
      expiresAt: otpExpiresAt,
      expiresInMinutes: OTP_TTL_MINUTES,
      requestType,
      businessName,
    };
  }

  async verifyRegistrationOtp(input: { email: string; otp: string }) {
    const email = input.email.trim().toLowerCase();

    const request: any = await RegistrationRequest.findOne({
      email,
      status: "pending_email",
    })
      .sort({ createdAt: -1 })
      .select("+otpHash");

    if (!request) {
      throw new AppError("Invalid or expired verification code.", 400);
    }

    if (!request.otpExpiresAt || request.otpExpiresAt.getTime() <= Date.now()) {
      throw new AppError(
        "Invalid or expired verification code. Please request a new code.",
        400,
      );
    }

    if (request.otpAttempts >= OTP_MAX_ATTEMPTS) {
      throw new AppError(
        "Too many invalid verification attempts. Please request a new code.",
        429,
      );
    }

    const candidateHash = this.hashOtp(email, input.otp);

    if (!this.otpMatches(request.otpHash, candidateHash)) {
      // Increment atomically so concurrent guesses cannot all read the same
      // attempt counter and bypass the five-attempt limit.
      const failed = await RegistrationRequest.findOneAndUpdate(
        {
          _id: request._id,
          status: "pending_email",
          otpExpiresAt: { $gt: new Date() },
          otpAttempts: { $lt: OTP_MAX_ATTEMPTS },
        },
        { $inc: { otpAttempts: 1 } },
        { new: true },
      );

      if (!failed) {
        const latest: any = await RegistrationRequest.findById(request._id)
          .select("+otpHash")
          .lean();

        if (!latest || latest.status !== "pending_email") {
          throw new AppError("Invalid or expired verification code.", 400);
        }

        if (!latest.otpExpiresAt || latest.otpExpiresAt.getTime() <= Date.now()) {
          throw new AppError(
            "Invalid or expired verification code. Please request a new code.",
            400,
          );
        }

        if (latest.otpAttempts >= OTP_MAX_ATTEMPTS) {
          throw new AppError(
            "Too many invalid verification attempts. Please request a new code.",
            429,
          );
        }
      }

      throw new AppError("The verification code is invalid.", 400);
    }

    const now = new Date();
    const verifiedRequest: any = await RegistrationRequest.findOneAndUpdate(
      {
        _id: request._id,
        status: "pending_email",
        otpHash: candidateHash,
        otpExpiresAt: { $gt: now },
        otpAttempts: { $lt: OTP_MAX_ATTEMPTS },
      },
      {
        $set: {
          status: "pending_approval",
          emailVerifiedAt: now,
          otpHash: null,
          otpExpiresAt: null,
          otpAttempts: 0,
        },
      },
      { new: true },
    );

    if (!verifiedRequest) {
      throw new AppError("Invalid or expired verification code.", 400);
    }

    try {
      await emailService.sendRegistrationSubmitted({
        to: verifiedRequest.email,
        firstName: verifiedRequest.firstName,
        requestType: verifiedRequest.requestType,
      });
    } catch (error) {
      console.error("[Registration submitted email failed]:", error);
    }

    const [publicRequest] = await this.enrichRequests([
      verifiedRequest.toObject(),
    ]);

    return {
      ...publicRequest,
      message:
        verifiedRequest.requestType === "new_business"
          ? "Email verified. Your business registration is now awaiting Super Admin approval."
          : "Email verified. Your request is now awaiting approval from the business owner or Super Admin.",
    };
  }

  async listForOwner(businessId: string, query: RegistrationListQuery) {
    const { page, limit, skip } = this.pagination(query);
    const status = query.status ?? "pending_approval";

    const filter: Record<string, unknown> = {
      businessId,
      requestType: "staff_join",
    };

    if (status !== "all") filter.status = status;

    const searchFilter = this.buildSearchFilter(query.search);
    Object.assign(filter, searchFilter);

    const [requests, total] = await Promise.all([
      RegistrationRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      RegistrationRequest.countDocuments(filter),
    ]);

    return {
      items: await this.enrichRequests(requests as any[]),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async listForSuperAdmin(query: RegistrationListQuery) {
    const { page, limit, skip } = this.pagination(query);
    const status = query.status ?? "pending_approval";
    const requestType = query.requestType ?? "all";

    const filter: Record<string, unknown> = {};

    if (status !== "all") filter.status = status;
    if (requestType !== "all") filter.requestType = requestType;

    const searchFilter = this.buildSearchFilter(query.search);
    Object.assign(filter, searchFilter);

    const [requests, total] = await Promise.all([
      RegistrationRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      RegistrationRequest.countDocuments(filter),
    ]);

    return {
      items: await this.enrichRequests(requests as any[]),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private async getReviewableRequest(
    requestId: string,
    businessId?: string,
    requestType?: RegistrationRequestType,
  ) {
    if (!mongoose.isValidObjectId(requestId)) {
      throw new AppError("Registration request not found.", 404);
    }

    const filter: Record<string, unknown> = { _id: requestId };
    if (businessId) filter.businessId = businessId;
    if (requestType) filter.requestType = requestType;

    const request: any = await RegistrationRequest.findOne(filter).select(
      "+passwordHash",
    );

    if (!request) {
      throw new AppError("Registration request not found.", 404);
    }

    if (request.status !== "pending_approval") {
      throw new AppError(
        "This registration request has already been reviewed.",
        409,
      );
    }

    if (!request.emailVerifiedAt) {
      throw new AppError(
        "This registration has not completed email verification.",
        400,
      );
    }

    return request;
  }

  private async approveNewBusinessRequest(
    request: any,
    reviewerId: string,
    reviewerType: ReviewerType,
  ) {
    const session = await mongoose.startSession();
    let approvedBusinessName = request.businessName || "";
    let approvedUserId: string | null = null;

    try {
      await session.withTransaction(async () => {
        const current: any = await RegistrationRequest.findOne({
          _id: request._id,
          status: "pending_approval",
        })
          .select("+passwordHash")
          .session(session);

        if (!current) {
          throw new AppError(
            "This registration request has already been reviewed.",
            409,
          );
        }

        const existingUser = await User.findOne({ email: current.email })
          .select("_id")
          .session(session);

        if (existingUser) {
          throw new AppError("Email is already registered.", 409);
        }

        const userId = new mongoose.Types.ObjectId();
        const businessId = new mongoose.Types.ObjectId();
        const name =
          current.businessName ||
          `${current.firstName} ${current.lastName}'s Business`;

        await Business.create(
          [
            {
              _id: businessId,
              name,
              ownerId: userId,
              status: "active",
            },
          ],
          { session },
        );

        await CustomerCodeCounter.create(
          [{ businessId, sequence: 0 }],
          { session },
        );

        await User.create(
          [
            {
              _id: userId,
              firstName: current.firstName,
              lastName: current.lastName,
              email: current.email,
              passwordHash: current.passwordHash,
              businessId,
              status: "active",
            },
          ],
          { session },
        );

        current.status = "approved";
        current.businessId = businessId;
        current.businessName = name;
        current.reviewedByType = reviewerType;
        current.reviewedBy = new mongoose.Types.ObjectId(reviewerId);
        current.reviewedAt = new Date();
        current.approvedUserId = userId;
        await current.save({ session });

        approvedBusinessName = name;
        approvedUserId = userId.toString();
      });
    } finally {
      await session.endSession();
    }

    let emailSent = true;
    try {
      await emailService.sendRegistrationApproved({
        to: request.email,
        firstName: request.firstName,
        requestType: "new_business",
        businessName: approvedBusinessName,
      });
    } catch (error) {
      emailSent = false;
      console.error("[Registration approved email failed]:", error);
    }

    const updated: any = await RegistrationRequest.findById(request._id).lean();

    return {
      request: (await this.enrichRequests([updated]))[0],
      approvedUserId,
      emailSent,
    };
  }

  private async approveStaffRequest(
    request: any,
    reviewerId: string,
    reviewerType: ReviewerType,
    roleIdOverride?: string,
  ) {
    const businessId = String(request.businessId);
    const roleId = roleIdOverride || String(request.requestedRoleId ?? "");

    if (!mongoose.isValidObjectId(roleId)) {
      throw new AppError(
        "Select an active role before approving this staff member.",
        422,
      );
    }

    const business = await Business.findOne({
      _id: businessId,
      status: "active",
    })
      .select("_id name")
      .lean();

    if (!business) {
      throw new AppError("The business for this request no longer exists.", 404);
    }

    const role: any = await BusinessRole.findOne({
      _id: roleId,
      businessId,
      isActive: true,
    })
      .select("_id name")
      .lean();

    if (!role) {
      throw new AppError(
        "The selected staff role is not active or does not belong to this business.",
        400,
      );
    }

    const subscription = await subscriptionAccessService.getForBusiness(
      businessId,
    );

    if (
      subscription.status === "active" &&
      subscription.staffLimit !== null &&
      subscription.staffCount >= subscription.staffLimit
    ) {
      throw new AppError(
        `Your current plan allows up to ${subscription.staffLimit} staff ${
          subscription.staffLimit === 1 ? "account" : "accounts"
        }. Upgrade your plan to add more staff.`,
        403,
      );
    }

    const session = await mongoose.startSession();
    let approvedUserId: string | null = null;

    try {
      await session.withTransaction(async () => {
        const current: any = await RegistrationRequest.findOne({
          _id: request._id,
          status: "pending_approval",
        })
          .select("+passwordHash")
          .session(session);

        if (!current) {
          throw new AppError(
            "This registration request has already been reviewed.",
            409,
          );
        }

        const existingUser = await User.findOne({ email: current.email })
          .select("_id")
          .session(session);

        if (existingUser) {
          throw new AppError("Email is already registered.", 409);
        }

        const [user]: any[] = await User.create(
          [
            {
              firstName: current.firstName,
              lastName: current.lastName,
              email: current.email,
              passwordHash: current.passwordHash,
              businessId: current.businessId,
              roleId: role._id,
              status: "active",
            },
          ],
          { session },
        );

        current.status = "approved";
        current.requestedRoleId = role._id;
        current.reviewedByType = reviewerType;
        current.reviewedBy = new mongoose.Types.ObjectId(reviewerId);
        current.reviewedAt = new Date();
        current.approvedUserId = user._id;
        current.businessName = current.businessName || (business as any).name;
        await current.save({ session });

        approvedUserId = user._id.toString();
      });
    } finally {
      await session.endSession();
    }

    let emailSent = true;
    try {
      await emailService.sendRegistrationApproved({
        to: request.email,
        firstName: request.firstName,
        requestType: "staff_join",
        businessName: (business as any).name,
        roleName: role.name,
      });
    } catch (error) {
      emailSent = false;
      console.error("[Registration approved email failed]:", error);
    }

    const updated: any = await RegistrationRequest.findById(request._id).lean();

    return {
      request: (await this.enrichRequests([updated]))[0],
      approvedUserId,
      emailSent,
    };
  }

  async approveByOwner(
    ownerId: string,
    businessId: string,
    requestId: string,
    roleId?: string,
  ) {
    await this.assertOwner(ownerId, businessId);

    const request = await this.getReviewableRequest(
      requestId,
      businessId,
      "staff_join",
    );

    return this.approveStaffRequest(
      request,
      ownerId,
      "owner",
      roleId,
    );
  }

  async approveBySuperAdmin(requestId: string, superAdminId: string, roleId?: string) {
    const request = await this.getReviewableRequest(requestId);

    if (request.requestType === "new_business") {
      return this.approveNewBusinessRequest(
        request,
        superAdminId,
        "superadmin",
      );
    }

    return this.approveStaffRequest(
      request,
      superAdminId,
      "superadmin",
      roleId,
    );
  }

  private async rejectRequest(
    request: any,
    reviewerId: string,
    reviewerType: ReviewerType,
    reason?: string,
  ) {
    const trimmedReason = reason?.trim() || null;
    const updated: any = await RegistrationRequest.findOneAndUpdate(
      { _id: request._id, status: "pending_approval" },
      {
        $set: {
          status: "rejected",
          reviewedByType: reviewerType,
          reviewedBy: new mongoose.Types.ObjectId(reviewerId),
          reviewedAt: new Date(),
          rejectionReason: trimmedReason,
        },
      },
      { new: true },
    ).lean();

    if (!updated) {
      throw new AppError(
        "This registration request has already been reviewed.",
        409,
      );
    }

    let emailSent = true;
    try {
      await emailService.sendRegistrationRejected({
        to: request.email,
        firstName: request.firstName,
        reason: trimmedReason,
      });
    } catch (error) {
      emailSent = false;
      console.error("[Registration rejected email failed]:", error);
    }

    return {
      request: (await this.enrichRequests([updated]))[0],
      emailSent,
    };
  }

  async rejectByOwner(
    ownerId: string,
    businessId: string,
    requestId: string,
    reason?: string,
  ) {
    await this.assertOwner(ownerId, businessId);

    const request = await this.getReviewableRequest(
      requestId,
      businessId,
      "staff_join",
    );

    return this.rejectRequest(request, ownerId, "owner", reason);
  }

  async rejectBySuperAdmin(
    requestId: string,
    superAdminId: string,
    reason?: string,
  ) {
    const request = await this.getReviewableRequest(requestId);

    return this.rejectRequest(
      request,
      superAdminId,
      "superadmin",
      reason,
    );
  }
}

export default new RegistrationRequestService();
