import mongoose from "mongoose";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import app from "../../../src/app";
import configEnv from "../../../src/configs/env";
import PaymentTransaction from "../../../src/models/payment-transaction.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "./sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "./sales.fixtures";

const endpoint = `${configEnv.API_BASE_PATH}/sales`;

describe("PayWay Payment Verification HTTP Integration", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let csrfToken = "";

  beforeAll(async () => {
    await connectTestDatabase();

    owner = await createSalesFixtures();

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
        await PaymentTransaction.deleteMany({
          businessId: new mongoose.Types.ObjectId(owner.businessId),
        });

        await cleanupSalesFixtures(owner.businessId, owner.userId);
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function authenticatedPost(
    saleId: string,
    body: Record<string, unknown>,
  ) {
    return request(app)
      .post(`${endpoint}/${saleId}/payments/payway/verify`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send(body);
  }

  it("rejects requests without authentication", async () => {
    const response = await request(app)
      .post(
        `${endpoint}/${new mongoose.Types.ObjectId().toString()}/payments/payway/verify`,
      )
      .send({
        paymentTransactionId: new mongoose.Types.ObjectId().toString(),
      });

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("rejects an invalid payment transaction ID", async () => {
    const response = await authenticatedPost(owner.productId.toString(), {
      paymentTransactionId: "invalid-transaction-id",
    });

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
  });

  it("rejects an invalid sale ID", async () => {
    const response = await authenticatedPost("invalid-sale-id", {
      paymentTransactionId: new mongoose.Types.ObjectId().toString(),
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it("returns 404 when the payment transaction does not exist", async () => {
    const response = await authenticatedPost(
      new mongoose.Types.ObjectId().toString(),
      {
        paymentTransactionId: new mongoose.Types.ObjectId().toString(),
      },
    );

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
  });

  it("rejects an invalid payment transaction ID when cancelling a PayWay checkout", async () => {
    const response = await request(app)
      .post(
        `${endpoint}/${new mongoose.Types.ObjectId().toString()}/payments/payway/cancel`,
      )
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send({ paymentTransactionId: "invalid-transaction-id" });

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
  });

  it("requires CSRF protection when cancelling a PayWay checkout", async () => {
    const response = await request(app)
      .post(
        `${endpoint}/${new mongoose.Types.ObjectId().toString()}/payments/payway/cancel`,
      )
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({
        paymentTransactionId: new mongoose.Types.ObjectId().toString(),
      });

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
  });
});
