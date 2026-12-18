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

describe("Sales Integration - Concurrent Refunds", () => {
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

  const getHeaders = () => ({
    Authorization: `Bearer ${fixtures.accessToken}`,
    Cookie: csrfCookie,
    "x-csrf-token": csrfToken,
  });

  async function createCompletedSale() {
    const createResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set(getHeaders())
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

    const completeResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/complete`)
      .set(getHeaders())
      .send({
        method: "cash",
      });

    expect(completeResponse.status).toBe(200);
    expect(completeResponse.body.data.status).toBe("completed");

    return saleId;
  }

  async function addRefund(saleId: string, amount: number, reason: string) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/refunds`)
      .set(getHeaders())
      .send({
        amount,
        reason,
      });
  }

  it("should prevent concurrent refunds from exceeding the refundable amount", async () => {
    // 1. Create and complete sale with full cash payment.
    const saleId = await createCompletedSale();

    // 2. Confirm sale total and payment.
    const saleBeforeRefund = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(saleBeforeRefund).toBeTruthy();
    expect(saleBeforeRefund?.grandTotal).toBe("10.00");
    expect(saleBeforeRefund?.payments).toHaveLength(1);
    expect(saleBeforeRefund?.payments[0].method).toBe("cash");
    expect(Number(saleBeforeRefund?.payments[0].amount)).toBe(10);

    // 3. Submit two refunds concurrently.
    const [refundA, refundB] = await Promise.all([
      addRefund(saleId, 7, "Concurrent refund A"),
      addRefund(saleId, 7, "Concurrent refund B"),
    ]);

    const responses = [refundA, refundB];

    const successfulResponses = responses.filter(
      (response) => response.status === 200,
    );

    const failedResponses = responses.filter(
      (response) => response.status !== 200,
    );

    // 4. Exactly one refund should succeed.
    expect(successfulResponses).toHaveLength(1);
    expect(failedResponses).toHaveLength(1);

    // 5. Verify the rejected request.
    expect(failedResponses[0].status).toBe(400);

    // 6. Verify persisted refund data.
    const saleAfterRefund = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(saleAfterRefund).toBeTruthy();
    expect(saleAfterRefund?.payments).toHaveLength(1);
    expect(saleAfterRefund?.refunds).toHaveLength(1);

    const totalRefunded = (saleAfterRefund?.refunds ?? []).reduce(
      (
        sum: number,
        refund: NonNullable<typeof saleAfterRefund>["refunds"][number],
      ) => sum + Number(refund.amount),
      0,
    );

    expect(totalRefunded).toBe(7);
    expect(saleAfterRefund?.refundedAmount).toBe("7");
    expect(saleAfterRefund?.grandTotal).toBe("10.00");
  });
});
