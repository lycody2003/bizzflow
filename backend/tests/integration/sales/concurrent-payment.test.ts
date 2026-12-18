import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import configEnv from "../../../src/configs/env";
import app from "../../../src/app";
import Sale from "../../../src/models/sale.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "./sales.test-setup";
import { createSalesFixtures, cleanupSalesFixtures } from "./sales.fixtures";

describe("Sales Integration - Concurrent Payments", () => {
  let fixtures: Awaited<ReturnType<typeof createSalesFixtures>>;
  let csrfToken: string;
  let csrfCookie: string;

  beforeAll(async () => {
    await connectTestDatabase();

    await Promise.all([
      mongoose
        .model("Business")
        .createCollection()
        .catch(() => undefined),
      mongoose
        .model("User")
        .createCollection()
        .catch(() => undefined),
      mongoose
        .model("Category")
        .createCollection()
        .catch(() => undefined),
      mongoose
        .model("Unit")
        .createCollection()
        .catch(() => undefined),
      mongoose
        .model("Product")
        .createCollection()
        .catch(() => undefined),
      mongoose
        .model("InventoryBalance")
        .createCollection()
        .catch(() => undefined),
      Sale.createCollection().catch(() => undefined),
      mongoose
        .model("StockMovement")
        .createCollection()
        .catch(() => undefined),
      mongoose
        .model("InvoiceCounter")
        .createCollection()
        .catch(() => undefined),
    ]);

    await Promise.all([
      mongoose.model("Business").ensureIndexes(),
      mongoose.model("User").ensureIndexes(),
      mongoose.model("Category").ensureIndexes(),
      mongoose.model("Unit").ensureIndexes(),
      mongoose.model("Product").ensureIndexes(),
      mongoose.model("InventoryBalance").ensureIndexes(),
      Sale.ensureIndexes(),
      mongoose.model("StockMovement").ensureIndexes(),
      mongoose.model("InvoiceCounter").ensureIndexes(),
    ]);

    fixtures = await createSalesFixtures();

    const csrfResponse = await request(app).get(
      `${configEnv.API_BASE_PATH}/csrf/token`,
    );

    expect(csrfResponse.status).toBe(200);

    csrfToken = csrfResponse.body.data.csrfToken;
    csrfCookie = `csrfToken=${csrfToken}`;
  });

  afterAll(async () => {
    if (fixtures) {
      await cleanupSalesFixtures(fixtures.businessId, fixtures.userId);
    }

    await disconnectTestDatabase();
  });

  it("should prevent concurrent payments from exceeding the sale total", async () => {
    const headers = {
      Authorization: `Bearer ${fixtures.accessToken}`,
      Cookie: csrfCookie,
      "x-csrf-token": csrfToken,
    };

    // 1. Create a draft sale.
    const createResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set(headers)
      .send({
        items: [
          {
            productId: fixtures.productId,
            quantity: 1,
          },
        ],
        currency: "USD",
      });

    expect(createResponse.status).toBe(201);

    const saleId = createResponse.body.data._id;

    // 2. Complete the sale.
    const completeResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/complete`)
      .set(headers)
      .send({ method: "cash" });

    expect(completeResponse.status).toBe(200);

    // Simulate a historical completed sale without payment records.
    await Sale.updateOne(
      { _id: saleId, businessId: fixtures.businessId },
      { $set: { payments: [], refundedAmount: "0", refunds: [] } },
    );

    // 3. Confirm the sale total is $10.
    const saleBeforePayment = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(saleBeforePayment).toBeTruthy();
    expect(saleBeforePayment?.grandTotal).toBe("10.00");

    // 4. Submit two payments concurrently.
    const [paymentA, paymentB] = await Promise.all([
      request(app)
        .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/payments`)
        .set(headers)
        .send({
          amount: 7,
          method: "cash",
        }),

      request(app)
        .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/payments`)
        .set(headers)
        .send({
          amount: 7,
          method: "cash",
        }),
    ]);

    const responses = [paymentA, paymentB];

    const successfulResponses = responses.filter(
      (response) => response.status === 200,
    );

    const failedResponses = responses.filter(
      (response) => response.status !== 200,
    );

    // 5. Exactly one payment should succeed.
    expect(successfulResponses).toHaveLength(1);
    expect(failedResponses).toHaveLength(1);

    // 6. Verify the rejected request.
    expect(failedResponses[0].status).toBe(400);

    // 7. Verify persisted payment data.
    const saleAfterPayment = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(saleAfterPayment).toBeTruthy();
    expect(saleAfterPayment?.payments).toHaveLength(1);

    const totalPaid = (saleAfterPayment?.payments ?? []).reduce(
      (
        sum: number,
        payment: NonNullable<typeof saleAfterPayment>["payments"][number],
      ) => sum + Number(payment.amount),
      0,
    );

    expect(totalPaid).toBe(7);
    expect(saleAfterPayment?.grandTotal).toBe("10.00");
  });
});
