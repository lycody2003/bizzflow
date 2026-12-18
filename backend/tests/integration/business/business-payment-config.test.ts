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
import BusinessPaymentConfig from "../../../src/models/business-payment-config.model";
import User from "../../../src/models/user.model";
import paymentCredentialEncryptionService from "../../../src/services/payments/credential-encryption.service";
import payWayConnectionVerificationService from "../../../src/services/payments/payway-connection-verification.service";
import tokenService from "../../../src/services/auth/token.service";

import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";

import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const endpoint =
  `${configEnv.API_BASE_PATH}/businesses/me/payment-config`;

const fakeApiKey = "test-payway-api-key-not-real-123";

describe("Business Payment Config Integration", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let nonOwnerId: mongoose.Types.ObjectId;
  let nonOwnerAccessToken = "";
  let csrfToken = "";

  beforeAll(async () => {
    await connectTestDatabase();

    await Promise.all([
      BusinessPaymentConfig.createCollection().catch(() => undefined),
      User.createCollection().catch(() => undefined),
    ]);

    await Promise.all([
      BusinessPaymentConfig.createIndexes(),
      User.createIndexes(),
    ]);

    owner = await createSalesFixtures();

    nonOwnerId = new mongoose.Types.ObjectId();

    const nonOwnerEmail =
      `payment-config-non-owner-${nonOwnerId.toString()}@example.com`;

    const nonOwner = await User.create({
      _id: nonOwnerId,
      firstName: "Non",
      lastName: "Owner",
      email: nonOwnerEmail,
      passwordHash: "integration-test-placeholder",
      businessId: new mongoose.Types.ObjectId(owner.businessId),
      status: "active",
    });

    nonOwnerAccessToken = tokenService.generateAccessToken({
      userId: nonOwner._id.toString(),
      email: nonOwner.email,
    });

    const csrfResponse = await request(app)
      .get(`${configEnv.API_BASE_PATH}/csrf/token`);

    expect(csrfResponse.status).toBe(200);
    csrfToken = csrfResponse.body.data.csrfToken;
    expect(typeof csrfToken).toBe("string");
    expect(csrfToken.length).toBeGreaterThan(0);
  });

  afterAll(async () => {
    try {
      if (owner) {
        await BusinessPaymentConfig.deleteMany({
          businessId: new mongoose.Types.ObjectId(owner.businessId),
        });
      }

      if (nonOwnerId) {
        await User.deleteOne({ _id: nonOwnerId });
      }

      if (owner) {
        await cleanupSalesFixtures(owner.businessId, owner.userId);
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function authenticatedGet() {
    return request(app)
      .get(endpoint)
      .query({ environment: "sandbox" })
      .set("Authorization", `Bearer ${owner.accessToken}`);
  }

  function authenticatedPut(body: Record<string, unknown>) {
    return request(app)
      .put(endpoint)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send(body);
  }

  function authenticatedPost(
    path: string,
    body: Record<string, unknown>,
  ) {
    return request(app)
      .post(`${endpoint}/${path}`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send(body);
  }

  function authenticatedAvailability() {
    return request(app)
      .get(`${endpoint}/status`)
      .set("Authorization", `Bearer ${owner.accessToken}`);
  }

  it("returns null when the business has no sandbox configuration", async () => {
    const response = await authenticatedGet();

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toBeNull();
  });

  it("reports unavailable before PayWay is configured", async () => {
    const response = await authenticatedAvailability();

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      available: false,
      status: "not_configured",
      environment: "sandbox",
    });
  });

  it("saves credentials without exposing the API key", async () => {
    const response = await authenticatedPut({
      environment: "sandbox",
      merchantId: "TEST-MERCHANT-001",
      apiKey: fakeApiKey,
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.data).toMatchObject({
      provider: "payway",
      environment: "sandbox",
      merchantId: "TEST-MERCHANT-001",
      status: "disabled",
    });

    expect(response.body.data).not.toHaveProperty("apiKey");
    expect(response.body.data).not.toHaveProperty("encryptedApiKey");
    expect(JSON.stringify(response.body)).not.toContain(fakeApiKey);
  });

  it("stores the API key encrypted in the database", async () => {
    const storedConfig = await BusinessPaymentConfig.findOne({
      businessId: new mongoose.Types.ObjectId(owner.businessId),
      provider: "payway",
      environment: "sandbox",
    }).select("+encryptedApiKey");

    expect(storedConfig).not.toBeNull();
    expect(storedConfig!.encryptedApiKey).not.toBe(fakeApiKey);
    expect(storedConfig!.encryptedApiKey).toMatch(/^v1\./);

    expect(
      paymentCredentialEncryptionService.decrypt(
        storedConfig!.encryptedApiKey,
      ),
    ).toBe(fakeApiKey);

    expect(storedConfig!.status).toBe("disabled");
  });

  it("returns the saved safe configuration to its owner", async () => {
    const response = await authenticatedGet();

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      provider: "payway",
      environment: "sandbox",
      merchantId: "TEST-MERCHANT-001",
      status: "disabled",
    });

    expect(response.body.data).not.toHaveProperty("encryptedApiKey");
    expect(response.body.data).not.toHaveProperty("apiKey");
  });

  it("reports unavailable while the saved configuration is disabled", async () => {
    const response = await authenticatedAvailability();

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      available: false,
      status: "disabled",
      environment: "sandbox",
    });
  });

  it("rejects credential updates without a valid CSRF token", async () => {
    const response = await request(app)
      .put(endpoint)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({
        environment: "sandbox",
        merchantId: "TEST-MERCHANT-002",
        apiKey: fakeApiKey,
      });

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
  });

  it("rejects an unsupported environment", async () => {
    const response = await request(app)
      .get(endpoint)
      .query({ environment: "production-invalid" })
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
  });

  it("rejects a non-owner accessing payment configuration", async () => {
    const response = await request(app)
      .get(endpoint)
      .query({ environment: "sandbox" })
      .set("Authorization", `Bearer ${nonOwnerAccessToken}`);

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
  });

  it("verifies the saved credentials and activates the sandbox configuration", async () => {
    const verifySpy = vi
      .spyOn(payWayConnectionVerificationService, "verifyCredentials")
      .mockResolvedValue(undefined);

    const response = await authenticatedPost("activate", {
      environment: "sandbox",
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      provider: "payway",
      environment: "sandbox",
      merchantId: "TEST-MERCHANT-001",
      status: "active",
    });
    expect(response.body.data).not.toHaveProperty("apiKey");
    expect(response.body.data).not.toHaveProperty("encryptedApiKey");
    expect(verifySpy).toHaveBeenCalledWith({
      environment: "sandbox",
      merchantId: "TEST-MERCHANT-001",
      apiKey: fakeApiKey,
    });

    verifySpy.mockRestore();
  });

  it("returns the active configuration status", async () => {
    const response = await authenticatedGet();

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("active");
  });

  it("reports availability after activation", async () => {
    const response = await authenticatedAvailability();

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      available: true,
      status: "active",
      environment: "sandbox",
    });
  });

  it("deactivates the sandbox configuration", async () => {
    const response = await authenticatedPost("deactivate", {
      environment: "sandbox",
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe("disabled");
  });

  it("reports unavailable after deactivation", async () => {
    const response = await authenticatedAvailability();

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      available: false,
      status: "disabled",
    });
  });
});
