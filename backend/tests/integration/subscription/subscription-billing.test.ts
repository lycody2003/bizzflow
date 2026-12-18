import mongoose from "mongoose";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import app from "../../../src/app";
import configEnv from "../../../src/configs/env";
import BusinessRole from "../../../src/models/business-role.model";
import BusinessSubscription from "../../../src/models/business-subscription.model";
import PlatformPaymentConfig from "../../../src/models/platform-payment-config.model";
import SubscriptionPayment from "../../../src/models/subscription-payment.model";
import SubscriptionPlan from "../../../src/models/subscription-plan.model";
import SuperAdmin from "../../../src/models/super-admin.model";
import User from "../../../src/models/user.model";
import paymentCredentialEncryptionService from "../../../src/services/payments/credential-encryption.service";
import platformPaymentConfigService from "../../../src/services/payments/platform-payment-config.service";
import payWayConnectionVerificationService from "../../../src/services/payments/payway-connection-verification.service";
import {
  platformPayWayCheckoutService,
  platformPayWayCloseTransactionService,
  platformPayWayTransactionVerificationService,
} from "../../../src/services/payments/platform-payway.service";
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

describe("Subscription billing and platform PayWay config", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let plan: any;
  let superAdmin: any;
  let superAdminToken = "";
  let csrfToken = "";
  let staffToken = "";
  let staffUserId = "";
  let staffRoleId = "";
  let paymentId = "";
  let merchantTransactionId = "";
  let firstEndsAt = "";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures({ subscription: false });

    const csrfResponse = await request(app).get(`${api}/csrf/token`);
    csrfToken = csrfResponse.body.data.csrfToken;

    plan = await SubscriptionPlan.create({
      name: `Self-Service Billing ${owner.businessId}`,
      nameKey: `self-service billing ${owner.businessId}`.toLowerCase(),
      description: "Self-service billing integration test plan",
      price: 10,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["dashboard", "sales"],
      staffLimit: 1,
      isActive: true,
    });

    await PlatformPaymentConfig.deleteMany({
      provider: "payway",
      environment: configEnv.PAYWAY_ENVIRONMENT,
    });

    await PlatformPaymentConfig.create({
      provider: "payway",
      environment: configEnv.PAYWAY_ENVIRONMENT,
      merchantId: "test-platform-merchant",
      encryptedApiKey: paymentCredentialEncryptionService.encrypt(
        "test-platform-api-key",
      ),
      status: "active",
    });

    const role = await BusinessRole.create({
      businessId: owner.businessId,
      name: "Billing Staff Viewer",
      nameKey: "billing staff viewer",
      permissions: ["dashboard.view"],
      isActive: true,
    });
    staffRoleId = role._id.toString();

    const staff = await User.create({
      firstName: "Billing",
      lastName: "Staff",
      email: `billing-staff-${owner.userId}@example.com`,
      passwordHash: "test-placeholder",
      businessId: owner.businessId,
      roleId: role._id,
      status: "active",
    });
    staffUserId = staff._id.toString();

    staffToken = tokenService.generateAccessToken({
      userId: staffUserId,
      email: staff.email,
    });

    superAdmin = await SuperAdmin.create({
      firstName: "Billing",
      lastName: "Admin",
      email: `billing-admin-${owner.userId}@example.com`,
      passwordHash: "test-placeholder",
      status: "active",
    });

    superAdminToken = tokenService.generateSuperAdminAccessToken({
      userId: superAdmin._id.toString(),
      email: superAdmin.email,
    });

  });

  afterAll(async () => {
    vi.restoreAllMocks();

    try {
      await Promise.all([
        SubscriptionPayment.deleteMany({
          businessId: owner.businessId,
        }),
        BusinessSubscription.deleteMany({
          businessId: owner.businessId,
        }),
        SubscriptionPlan.deleteOne({ _id: plan?._id }),
        PlatformPaymentConfig.deleteMany({
          $or: [
            {
              provider: "payway",
              environment: configEnv.PAYWAY_ENVIRONMENT,
              merchantId: "test-platform-merchant",
            },
            {
              provider: "payway",
              environment: "production",
              merchantId: "test-production-merchant",
            },
          ],
        }),
        BusinessRole.deleteMany({ businessId: owner.businessId }),
        User.deleteMany({
          businessId: owner.businessId,
          _id: { $ne: owner.userId },
        }),
        SuperAdmin.deleteOne({ _id: superAdmin?._id }),
      ]);

      await cleanupSalesFixtures(owner.businessId, owner.userId);
    } finally {
      await disconnectTestDatabase();
    }
  });

  function ownerRequest(
    method: "get" | "post" | "put" | "patch" | "delete",
    path: string,
    body?: Record<string, unknown>,
    token = owner.accessToken,
  ) {
    const requestBuilder = request(app)
      [method](`${api}${path}`)
      .set("Authorization", `Bearer ${token}`);

    if (method !== "get") {
      requestBuilder
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? requestBuilder.send(body) : requestBuilder;
  }

  async function adminRequest(
    method: "get" | "put" | "post",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const req = request(app)
      [method](`${api}/superadmin${path}`)
      .set("Authorization", `Bearer ${superAdminToken}`);

    if (method !== "get") {
      req
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? req.send(body) : req;
  }

  it("configures platform PayWay integration for subscription payments", async () => {
    const noAuth = await request(app).get(
      `${api}/superadmin/payment-config?environment=production`,
    );
    expect(noAuth.status).toBe(401);

    const missing = await adminRequest(
      "get",
      "/payment-config?environment=production",
    );
    expect(missing.status).toBe(200);
    expect(missing.body.data).toBeNull();

    const invalid = await adminRequest("put", "/payment-config", {
      environment: "production",
      merchantId: "test-production-merchant",
    });
    expect(invalid.status).toBe(422);

    const saved = await adminRequest("put", "/payment-config", {
      environment: "production",
      merchantId: "test-production-merchant",
      apiKey: "test-production-api-key",
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({
      environment: "production",
      merchantId: "test-production-merchant",
      status: "disabled",
    });
    expect(saved.body.data).not.toHaveProperty("apiKey");
    expect(saved.body.data).not.toHaveProperty("encryptedApiKey");

    const connectionVerifySpy = vi
      .spyOn(payWayConnectionVerificationService, "verifyCredentials")
      .mockResolvedValue(undefined);

    const activated = await adminRequest(
      "post",
      "/payment-config/activate",
      { environment: "production" },
    );
    expect(activated.status).toBe(200);
    expect(activated.body.data.status).toBe("active");
    expect(connectionVerifySpy).toHaveBeenCalledWith({
      environment: "production",
      merchantId: "test-production-merchant",
      apiKey: "test-production-api-key",
    });

    const deactivated = await adminRequest(
      "post",
      "/payment-config/deactivate",
      { environment: "production" },
    );
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.status).toBe("disabled");
  });

  it("requires an authenticated owner for the subscription portal", async () => {
    const noAuth = await request(app).get(`${api}/subscription`);
    expect(noAuth.status).toBe(401);

    const staff = await ownerRequest("get", "/subscription", undefined, staffToken);
    expect(staff.status).toBe(403);
  });

  it("returns the portal overview, available plans and payment availability", async () => {
    const response = await ownerRequest("get", "/subscription");

    expect(response.status).toBe(200);
    const data = response.body.data;

    expect(data.current.status).toBe("none");
    expect(data.payment.available).toBe(true);
    expect(data.payment.environment).toBe(configEnv.PAYWAY_ENVIRONMENT);
    expect(data.pendingPayment).toBeNull();

    const planSummary = data.plans.find(
      (item: any) => item.id === plan._id.toString(),
    );
    expect(planSummary).toMatchObject({
      name: plan.name,
      price: 10,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["dashboard", "sales"],
      staffLimit: 1,
    });
    expect(data.moduleCatalog).toHaveLength(8);
    expect(data.payments).toEqual([]);

    const me = await ownerRequest("get", "/auth/me");
    expect(me.body.data.permissions).toEqual([]);
    expect(me.body.data.subscription.status).toBe("none");

    const moduleRequest = await ownerRequest("get", "/dashboard/overview");
    expect(moduleRequest.status).toBe(403);

    const settingsRequest = await ownerRequest(
      "get",
      "/businesses/me/payment-config?environment=sandbox",
    );
    expect(settingsRequest.status).toBe(403);
  });

  it("creates a pending KHQR checkout and blocks a second pending payment", async () => {
    const checkoutSpy = vi
      .spyOn(platformPayWayCheckoutService, "createCheckout")
      .mockResolvedValue({
        status: { code: "00", message: "Success" },
        qrString: "SUBSCRIPTION_TEST_QR",
        qrImage: "data:image/png;base64,SUBSCRIPTION_TEST_QR",
        transaction_id: "PROVIDER_SUB_1",
      });

    const response = await ownerRequest("post", "/subscription/checkout", {
      planId: plan._id.toString(),
      idempotencyKey: "billing-checkout-test-0001",
    });
    expect(response.status).toBe(201);
    const payment = response.body.data.payment;

    expect(payment).toMatchObject({
      planId: plan._id.toString(),
      planName: plan.name,
      billingCycle: "monthly",
      amount: 10,
      currency: "USD",
      status: "pending",
      qrString: "SUBSCRIPTION_TEST_QR",
      qrImage: "data:image/png;base64,SUBSCRIPTION_TEST_QR",
    });
    expect(payment.expiresAt).toBeTruthy();
    expect(response.body.data.subscription.status).toBe("none");

    paymentId = payment.id;
    merchantTransactionId = payment.merchantTransactionId;
    expect(merchantTransactionId).toBeTruthy();
    expect(checkoutSpy).toHaveBeenCalledTimes(1);

    const sameIdempotency = await ownerRequest(
      "post",
      "/subscription/checkout",
      {
        planId: plan._id.toString(),
        idempotencyKey: "billing-checkout-test-0001",
      },
    );
    expect(sameIdempotency.status).toBe(201);
    expect(sameIdempotency.body.data.payment.id).toBe(paymentId);
    expect(checkoutSpy).toHaveBeenCalledTimes(1);

    const duplicatePending = await ownerRequest(
      "post",
      "/subscription/checkout",
      {
        planId: plan._id.toString(),
        idempotencyKey: "billing-checkout-test-0002",
      },
    );
    expect(duplicatePending.status).toBe(409);
  });

  it("keeps the subscription pending until PayWay approves the payment", async () => {
    vi.spyOn(
      platformPayWayTransactionVerificationService,
      "checkTransaction",
    ).mockResolvedValueOnce({
      status: {
        code: "6",
        message: "Transaction not found",
        tran_id: merchantTransactionId,
      },
      data: null,
    });

    const pending = await ownerRequest(
      "post",
      `/subscription/payments/${paymentId}/verify`,
      {},
    );
    expect(pending.status).toBe(200);
    expect(pending.body.data.payment.status).toBe("pending");
    expect(pending.body.data.providerPaymentStatus).toBe("PENDING");
    expect(pending.body.data.subscription.status).toBe("none");
  });

  it("activates the plan and restrictions when PayWay approves the KHQR payment", async () => {
    vi.spyOn(
      platformPayWayTransactionVerificationService,
      "checkTransaction",
    ).mockResolvedValueOnce({
      status: { code: "00", message: "Success", tran_id: merchantTransactionId },
      data: {
        payment_status_code: 0,
        payment_status: "APPROVED",
        total_amount: 10,
        payment_amount: 10,
        payment_currency: "USD",
      },
    });

    const response = await ownerRequest(
      "post",
      `/subscription/payments/${paymentId}/verify`,
      {},
    );

    expect(response.status).toBe(200);
    expect(response.body.data.payment.status).toBe("succeeded");
    expect(response.body.data.providerPaymentStatus).toBe("APPROVED");

    const subscription = response.body.data.subscription;
    expect(subscription).toMatchObject({
      status: "active",
      planId: plan._id.toString(),
      planName: plan.name,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["dashboard", "sales"],
      staffLimit: 1,
    });
    expect(subscription.endsAt).toBeTruthy();

    firstEndsAt = subscription.endsAt;

    const me = await ownerRequest("get", "/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.permissions).toContain("dashboard.view");
    expect(me.body.data.permissions).toContain("sales.view");
    expect(me.body.data.permissions).not.toContain("products.view");
    expect(me.body.data.permissions).not.toContain("reports.view");
    expect(me.body.data.subscription.status).toBe("active");
    expect(me.body.data.subscription.planName).toBe(plan.name);
  });

  it("does not extend the subscription twice when verification is retried", async () => {
    const verifySpy = vi.spyOn(
      platformPayWayTransactionVerificationService,
      "checkTransaction",
    );

    const response = await ownerRequest(
      "post",
      `/subscription/payments/${paymentId}/verify`,
      {},
    );

    expect(response.status).toBe(200);
    expect(response.body.data.payment.status).toBe("succeeded");
    expect(response.body.data.subscription.endsAt).toBe(firstEndsAt);
    expect(verifySpy).not.toHaveBeenCalled();

    const overview = await ownerRequest("get", "/subscription");
    expect(overview.body.data.payments[0]).toMatchObject({
      id: paymentId,
      status: "succeeded",
      planName: plan.name,
      amount: 10,
      currency: "USD",
    });
    expect(overview.body.data.pendingPayment).toBeNull();
  });

  it("extends the subscription for a renewal payment", async () => {
    vi.spyOn(platformPayWayCheckoutService, "createCheckout").mockResolvedValue({
      status: { code: "00", message: "Success" },
      qrString: "SUBSCRIPTION_RENEWAL_QR",
      transaction_id: "PROVIDER_SUB_RENEWAL",
    });

    const checkoutResponse = await ownerRequest(
      "post",
      "/subscription/checkout",
      {
        planId: plan._id.toString(),
        idempotencyKey: "billing-checkout-renewal-0001",
      },
    );
    expect(checkoutResponse.status).toBe(201);

    const renewalPayment = checkoutResponse.body.data.payment;
    expect(renewalPayment.status).toBe("pending");

    vi.spyOn(
      platformPayWayTransactionVerificationService,
      "checkTransaction",
    ).mockResolvedValueOnce({
      status: {
        code: "00",
        message: "Success",
        tran_id: renewalPayment.merchantTransactionId,
      },
      data: {
        payment_status_code: 0,
        payment_status: "APPROVED",
        total_amount: 10,
        payment_amount: 10,
        payment_currency: "USD",
      },
    });

    const verified = await ownerRequest(
      "post",
      `/subscription/payments/${renewalPayment.id}/verify`,
      {},
    );
    expect(verified.status).toBe(200);

    const newEndsAt = new Date(verified.body.data.subscription.endsAt).getTime();
    const oldEndsAt = new Date(firstEndsAt).getTime();
    const addedDays = (newEndsAt - oldEndsAt) / 86_400_000;

    expect(newEndsAt).toBeGreaterThan(oldEndsAt);
    expect(addedDays).toBeGreaterThanOrEqual(28);
    expect(addedDays).toBeLessThanOrEqual(32);
  });

  it("cancels a pending KHQR payment and closes it at PayWay", async () => {
    vi.spyOn(platformPayWayCheckoutService, "createCheckout").mockResolvedValue({
      status: { code: "00", message: "Success" },
      qrString: "SUBSCRIPTION_CANCEL_QR",
      transaction_id: "PROVIDER_SUB_CANCEL",
    });

    const checkoutResponse = await ownerRequest(
      "post",
      "/subscription/checkout",
      {
        planId: plan._id.toString(),
        idempotencyKey: "billing-checkout-cancel-0001",
      },
    );
    expect(checkoutResponse.status).toBe(201);

    const payment = checkoutResponse.body.data.payment;
    const closeSpy = vi
      .spyOn(platformPayWayCloseTransactionService, "closeTransaction")
      .mockResolvedValue(undefined);

    const cancelled = await ownerRequest(
      "post",
      `/subscription/payments/${payment.id}/cancel`,
      {},
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.payment.status).toBe("cancelled");
    expect(closeSpy).toHaveBeenCalledWith({
      businessId: owner.businessId,
      environment: configEnv.PAYWAY_ENVIRONMENT,
      merchantTransactionId: payment.merchantTransactionId,
    });

    const verifyCancelled = await ownerRequest(
      "post",
      `/subscription/payments/${payment.id}/verify`,
      {},
    );
    expect(verifyCancelled.status).toBe(409);

    const overview = await ownerRequest("get", "/subscription");
    expect(overview.body.data.pendingPayment).toBeNull();
  });

  it("blocks checkout when platform payment integration is disabled", async () => {
    await PlatformPaymentConfig.updateMany(
      { provider: "payway", environment: configEnv.PAYWAY_ENVIRONMENT },
      { $set: { status: "disabled" } },
    );

    const overview = await ownerRequest("get", "/subscription");
    expect(overview.body.data.payment.available).toBe(false);

    const checkout = await ownerRequest("post", "/subscription/checkout", {
      planId: plan._id.toString(),
      idempotencyKey: "billing-checkout-disabled-0001",
    });
    expect(checkout.status).toBe(503);

    await PlatformPaymentConfig.updateMany(
      { provider: "payway", environment: configEnv.PAYWAY_ENVIRONMENT },
      { $set: { status: "active" } },
    );
  });
});
