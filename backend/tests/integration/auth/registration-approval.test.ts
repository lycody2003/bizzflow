import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import app from "../../../src/app";
import configEnv from "../../../src/configs/env";
import Business from "../../../src/models/business.model";
import BusinessRole from "../../../src/models/business-role.model";
import CustomerCodeCounter from "../../../src/models/customer-code-counter.model";
import RefreshToken from "../../../src/models/refresh-token.model";
import RegistrationRequest from "../../../src/models/registration-request.model";
import SuperAdmin from "../../../src/models/super-admin.model";
import User from "../../../src/models/user.model";
import emailService from "../../../src/services/email/email.service";
import tokenService from "../../../src/services/auth/token.service";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const api = configEnv.API_BASE_PATH;
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const newOwnerEmail = `registration-owner-${suffix}@example.com`;
const ownerApprovedStaffEmail = `registration-staff-owner-${suffix}@example.com`;
const superAdminApprovedStaffEmail = `registration-staff-admin-${suffix}@example.com`;
const rejectedStaffEmail = `registration-staff-rejected-${suffix}@example.com`;
const allEmails = [
  newOwnerEmail,
  ownerApprovedStaffEmail,
  superAdminApprovedStaffEmail,
  rejectedStaffEmail,
];

const newOwnerPassword = "NewOwnerPassword123!";
const staffPassword = "NewStaffPassword123!";

describe("Registration email OTP and approval workflow", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let admin: any;
  let adminToken = "";
  let csrfToken = "";
  let staffRole: any;
  let newOwnerRequestId = "";
  let newBusinessId = "";
  let newOwnerLoginEmail = "";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures();

    admin = await SuperAdmin.create({
      firstName: "Registration",
      lastName: "Admin",
      email: `registration-admin-${suffix}@example.com`,
      passwordHash: "test-placeholder",
      status: "active",
    });

    adminToken = tokenService.generateSuperAdminAccessToken({
      userId: admin._id.toString(),
      email: admin.email,
    });

    staffRole = await BusinessRole.create({
      businessId: owner.businessId,
      name: `Registration Cashier ${suffix}`,
      nameKey: `registration cashier ${suffix}`,
      permissions: ["sales.view"],
      isActive: true,
    });

    const csrfResponse = await request(app).get(`${api}/csrf/token`);
    csrfToken = csrfResponse.body.data.csrfToken;
  });

  afterAll(async () => {
    try {
      const createdUsers = await User.find({ email: { $in: allEmails } })
        .select("_id")
        .lean();
      const userIds = createdUsers.map(user => user._id);

      await Promise.all([
        RegistrationRequest.deleteMany({ email: { $in: allEmails } }),
        RefreshToken.deleteMany({ userId: { $in: userIds } }),
        User.deleteMany({ email: { $in: allEmails } }),
        CustomerCodeCounter.deleteMany({
          businessId: newBusinessId || { $exists: false },
        }),
      ]);

      if (newBusinessId) {
        await Business.deleteMany({ _id: newBusinessId });
      }

      if (staffRole) {
        await BusinessRole.deleteOne({ _id: staffRole._id });
      }

      await Promise.all([
        BusinessRole.deleteMany({ businessId: owner.businessId }),
        cleanupSalesFixtures(owner.businessId, owner.userId),
      ]);

      if (admin) {
        await SuperAdmin.deleteOne({ _id: admin._id });
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function publicPost(path: string, body: Record<string, unknown>) {
    return request(app)
      .post(`${api}${path}`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send(body);
  }

  function login(email: string, password: string) {
    return publicPost("/auth/login", { email, password });
  }

  function ownerRequest(
    method: "get" | "post",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const req = request(app)
      [method](`${api}${path}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    if (method !== "get") {
      req
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? req.send(body) : req;
  }

  function adminRequest(
    method: "get" | "post",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const req = request(app)
      [method](`${api}/superadmin${path}`)
      .set("Authorization", `Bearer ${adminToken}`);

    if (method !== "get") {
      req
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? req.send(body) : req;
  }

  it("exposes business join details with active roles for invitation links", async () => {
    const response = await request(app).get(
      `${api}/auth/registration/business/${owner.businessId}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe(owner.business.name);
    expect(response.body.data.roles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: staffRole._id.toString(),
          name: staffRole.name,
        }),
      ]),
    );
  });

  it("requests an email OTP for a new business and blocks login until email verification", async () => {
    const otpSpy = vi
      .spyOn(emailService, "sendRegistrationOtp")
      .mockResolvedValue(undefined);

    const response = await publicPost("/auth/register/request-otp", {
      firstName: "Nora",
      lastName: "Park",
      email: newOwnerEmail,
      password: newOwnerPassword,
      requestType: "new_business",
      businessName: "Fresh Mart",
    });

    expect(response.status).toBe(200);
    expect(response.body.data.email).toBe(newOwnerEmail);
    expect(response.body.data.expiresInMinutes).toBe(10);
    expect(otpSpy).toHaveBeenCalledTimes(1);

    const otp = (otpSpy.mock.calls[0][0] as any).otp as string;
    expect(otp).toMatch(/^\d{6}$/);

    const pending = await RegistrationRequest.findOne({
      email: newOwnerEmail,
    }).select("+passwordHash +otpHash");
    expect(pending?.status).toBe("pending_email");
    expect(pending?.passwordHash).toBeTruthy();
    expect(pending?.otpHash).toBeTruthy();
    expect(pending?.emailVerifiedAt).toBeNull();

    const loginBeforeOtp = await login(newOwnerEmail, newOwnerPassword);
    expect(loginBeforeOtp.status).toBe(403);
    expect(loginBeforeOtp.body.message).toMatch(/verify your email/i);

    const wrongOtp = otp === "000000" ? "111111" : "000000";
    const wrong = await publicPost("/auth/register/verify-otp", {
      email: newOwnerEmail,
      otp: wrongOtp,
    });
    expect(wrong.status).toBe(400);
    const afterWrong = await RegistrationRequest.findOne({
      email: newOwnerEmail,
    }).select("+otpHash");
    expect(afterWrong?.otpAttempts).toBe(1);

    const submittedSpy = vi
      .spyOn(emailService, "sendRegistrationSubmitted")
      .mockResolvedValue(undefined);

    const verified = await publicPost("/auth/register/verify-otp", {
      email: newOwnerEmail,
      otp,
    });
    expect(verified.status).toBe(200);
    expect(verified.body.data.status).toBe("pending_approval");
    expect(verified.body.data.emailVerifiedAt).toBeTruthy();
    expect(verified.body.message).toMatch(/awaiting Super Admin approval/i);
    expect(submittedSpy).toHaveBeenCalledTimes(1);

    const approvedRequest = await RegistrationRequest.findOne({
      email: newOwnerEmail,
    }).select("+otpHash");
    expect(approvedRequest?.status).toBe("pending_approval");
    expect(approvedRequest?.otpHash).toBeNull();

    const loginBeforeApproval = await login(newOwnerEmail, newOwnerPassword);
    expect(loginBeforeApproval.status).toBe(403);
    expect(loginBeforeApproval.body.message).toMatch(/awaiting approval/i);

    newOwnerRequestId = verified.body.data.id;
  });

  it("only lets a Super Admin approve a new business registration and sends the approval email", async () => {
    const blockedOwnerAttempt = await ownerRequest(
      "post",
      `/registration-requests/${newOwnerRequestId}/approve`,
      {},
    );
    expect(blockedOwnerAttempt.status).toBe(404);

    const approveEmailSpy = vi
      .spyOn(emailService, "sendRegistrationApproved")
      .mockResolvedValue(undefined);

    const response = await adminRequest(
      "post",
      `/registration-requests/${newOwnerRequestId}/approve`,
      {},
    );

    expect(response.status).toBe(200);
    expect(response.body.data.request.status).toBe("approved");
    expect(response.body.data.request.reviewedByType).toBe("superadmin");
    expect(response.body.data.emailSent).toBe(true);
    expect(response.body.data.approvedUserId).toBeTruthy();
    expect(approveEmailSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: newOwnerEmail,
        requestType: "new_business",
        businessName: "Fresh Mart",
      }),
    );

    const user = await User.findOne({ email: newOwnerEmail }).lean();
    expect(user).toBeTruthy();
    expect(user?.status).toBe("active");
    expect(user?.roleId).toBeNull();
    expect(user?.businessId).toBeTruthy();

    const business = await Business.findById(user?.businessId).lean();
    expect(business).toBeTruthy();
    expect(business?.name).toBe("Fresh Mart");
    expect(String(business?.ownerId)).toBe(String(user?._id));

    const counter = await CustomerCodeCounter.findOne({
      businessId: user?.businessId,
    });
    expect(counter).toBeTruthy();

    newBusinessId = String(user?.businessId);
    newOwnerLoginEmail = newOwnerEmail;

    const loginAfterApproval = await login(newOwnerEmail, newOwnerPassword);
    expect(loginAfterApproval.status).toBe(200);
    expect(loginAfterApproval.body.data.accessToken).toBeTruthy();
  });

  it("lets the business owner approve a staff join request and creates the staff account", async () => {
    const otpSpy = vi
      .spyOn(emailService, "sendRegistrationOtp")
      .mockResolvedValue(undefined);

    const response = await publicPost("/auth/register/request-otp", {
      firstName: "Milo",
      lastName: "Tan",
      email: ownerApprovedStaffEmail,
      password: staffPassword,
      requestType: "staff_join",
      businessId: owner.businessId,
      requestedRoleId: staffRole._id.toString(),
    });
    expect(response.status).toBe(200);

    const otp = (otpSpy.mock.calls[0][0] as any).otp as string;
    const verified = await publicPost("/auth/register/verify-otp", {
      email: ownerApprovedStaffEmail,
      otp,
    });
    expect(verified.status).toBe(200);
    expect(verified.body.data.status).toBe("pending_approval");

    const pendingList = await ownerRequest(
      "get",
      "/registration-requests?status=pending_approval",
    );
    expect(pendingList.status).toBe(200);
    const pendingItem = pendingList.body.data.items.find(
      (item: any) => item.email === ownerApprovedStaffEmail,
    );
    expect(pendingItem).toMatchObject({
      requestType: "staff_join",
      requestedRole: {
        id: staffRole._id.toString(),
        name: staffRole.name,
      },
    });

    const approvedSpy = vi
      .spyOn(emailService, "sendRegistrationApproved")
      .mockResolvedValue(undefined);

    const approved = await ownerRequest(
      "post",
      `/registration-requests/${pendingItem.id}/approve`,
      { roleId: staffRole._id.toString() },
    );

    expect(approved.status).toBe(200);
    expect(approved.body.data.request.status).toBe("approved");
    expect(approved.body.data.request.reviewedByType).toBe("owner");
    expect(approved.body.data.emailSent).toBe(true);
    expect(approvedSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ownerApprovedStaffEmail,
        requestType: "staff_join",
        businessName: owner.business.name,
        roleName: staffRole.name,
      }),
    );

    const staff = await User.findOne({ email: ownerApprovedStaffEmail }).lean();
    expect(staff?.status).toBe("active");
    expect(String(staff?.businessId)).toBe(owner.businessId);
    expect(String(staff?.roleId)).toBe(staffRole._id.toString());

    const staffLogin = await login(ownerApprovedStaffEmail, staffPassword);
    expect(staffLogin.status).toBe(200);
  });

  it("lets a Super Admin approve a staff join request as well", async () => {
    const otpSpy = vi
      .spyOn(emailService, "sendRegistrationOtp")
      .mockResolvedValue(undefined);

    const response = await publicPost("/auth/register/request-otp", {
      firstName: "Ivy",
      lastName: "Chen",
      email: superAdminApprovedStaffEmail,
      password: staffPassword,
      requestType: "staff_join",
      businessId: owner.businessId,
      requestedRoleId: staffRole._id.toString(),
    });
    expect(response.status).toBe(200);

    const otp = (otpSpy.mock.calls[0][0] as any).otp as string;
    const verified = await publicPost("/auth/register/verify-otp", {
      email: superAdminApprovedStaffEmail,
      otp,
    });
    expect(verified.status).toBe(200);
    const requestId = verified.body.data.id;

    const adminList = await adminRequest(
      "get",
      `/registration-requests?status=pending_approval&requestType=staff_join&search=${encodeURIComponent(superAdminApprovedStaffEmail)}`,
    );
    expect(adminList.status).toBe(200);
    expect(
      adminList.body.data.items.some(
        (item: any) => item.email === superAdminApprovedStaffEmail,
      ),
    ).toBe(true);

    const approvedSpy = vi
      .spyOn(emailService, "sendRegistrationApproved")
      .mockResolvedValue(undefined);

    const approved = await adminRequest(
      "post",
      `/registration-requests/${requestId}/approve`,
      { roleId: staffRole._id.toString() },
    );

    expect(approved.status).toBe(200);
    expect(approved.body.data.request.reviewedByType).toBe("superadmin");
    expect(approved.body.data.emailSent).toBe(true);
    expect(approvedSpy).toHaveBeenCalledTimes(1);

    const staff = await User.findOne({
      email: superAdminApprovedStaffEmail,
    }).lean();
    expect(staff?.status).toBe("active");
    expect(String(staff?.roleId)).toBe(staffRole._id.toString());
  });

  it("rejects a request from the owner queue and emails the applicant", async () => {
    const otpSpy = vi
      .spyOn(emailService, "sendRegistrationOtp")
      .mockResolvedValue(undefined);

    const response = await publicPost("/auth/register/request-otp", {
      firstName: "Rita",
      lastName: "Lom",
      email: rejectedStaffEmail,
      password: staffPassword,
      requestType: "staff_join",
      businessId: owner.businessId,
      requestedRoleId: staffRole._id.toString(),
    });
    expect(response.status).toBe(200);

    const otp = (otpSpy.mock.calls[0][0] as any).otp as string;
    const verified = await publicPost("/auth/register/verify-otp", {
      email: rejectedStaffEmail,
      otp,
    });
    expect(verified.status).toBe(200);

    const rejectedSpy = vi
      .spyOn(emailService, "sendRegistrationRejected")
      .mockResolvedValue(undefined);

    const rejected = await ownerRequest(
      "post",
      `/registration-requests/${verified.body.data.id}/reject`,
      { reason: "We need a different schedule." },
    );

    expect(rejected.status).toBe(200);
    expect(rejected.body.data.request.status).toBe("rejected");
    expect(rejected.body.data.request.rejectionReason).toBe(
      "We need a different schedule.",
    );
    expect(rejectedSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: rejectedStaffEmail,
        reason: "We need a different schedule.",
      }),
    );

    const rejectedUser = await User.findOne({
      email: rejectedStaffEmail,
    }).lean();
    expect(rejectedUser).toBeNull();
  });
});
