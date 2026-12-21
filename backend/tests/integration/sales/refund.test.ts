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
import {
  createSalesFixtures,
  cleanupSalesFixtures,
} from "./sales.fixtures";

describe("Sales Integration - Refunds", () => {
  let fixtures: Awaited<ReturnType<typeof createSalesFixtures>>;
  let csrfToken: string;
  let csrfCookie: string;

  beforeAll(async () => {
    await connectTestDatabase();

    await Promise.all([
      mongoose.model("Business").createCollection(),
      mongoose.model("User").createCollection(),
      mongoose.model("Category").createCollection(),
      mongoose.model("Unit").createCollection(),
      mongoose.model("Product").createCollection(),
      mongoose.model("InventoryBalance").createCollection(),
      Sale.createCollection(),
      mongoose.model("StockMovement").createCollection(),
      mongoose.model("InvoiceCounter").createCollection(),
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

    const csrfResponse = await request(app)
      .get(`${configEnv.API_BASE_PATH}/csrf/token`);

    expect(csrfResponse.status).toBe(200);

    csrfToken = csrfResponse.body.data.csrfToken;
    csrfCookie = `csrfToken=${csrfToken}`;
  });

  afterAll(async () => {
    if (fixtures) {
      await cleanupSalesFixtures(
        fixtures.businessId,
        fixtures.userId,
      );
    }

    await disconnectTestDatabase();
  });

  async function createLegacyCompletedSale() {
    const saleId = await createCompletedSale();

    await Sale.updateOne(
      { _id: saleId, businessId: fixtures.businessId },
      { $set: { payments: [], refundedAmount: "0", refunds: [] } },
    );

    return saleId;
  }

  async function createCompletedSale() {
    const createResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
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
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({ method: "cash" });

    expect(completeResponse.status).toBe(200);

    return saleId;
  }

  async function addPayment(saleId: string, amount: number) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/payments`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({
        amount,
        method: "cash",
      });
  }

  async function addRefund(
    saleId: string,
    refund: {
      amount: string | number;
      reason: string;
    },
  ) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/refunds`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send(refund);
  }

  it("should record a valid refund", async () => {
    const saleId = await createLegacyCompletedSale();

    const paymentResponse = await addPayment(saleId, 10);

    expect(paymentResponse.status).toBe(200);

    const refundResponse = await addRefund(saleId, {
      amount: 5,
      reason: "Customer returned part of the purchase",
    });

    expect(refundResponse.status).toBe(200);
    expect(refundResponse.body.success).toBe(true);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale).toBeTruthy();
    expect(sale?.refunds).toHaveLength(1);
    expect(sale?.refunds[0].amount).toBe("5");
    expect(sale?.refunds[0].reason).toBe(
      "Customer returned part of the purchase",
    );
    expect(sale?.refundedAmount).toBe("5");
    expect(sale?.refunds[0].refundedBy.toString()).toBe(
      fixtures.userId,
    );
  });

  it("should reject a refund exceeding the refundable amount", async () => {
    const saleId = await createLegacyCompletedSale();

    const paymentResponse = await addPayment(saleId, 5);

    expect(paymentResponse.status).toBe(200);

    const refundResponse = await addRefund(saleId, {
      amount: 6,
      reason: "Refund attempt",
    });

    expect(refundResponse.status).toBe(400);
    expect(refundResponse.body.success).toBe(false);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.refunds).toHaveLength(0);
    expect(sale?.refundedAmount).toBe("0");
  });

  it("should reject a zero refund amount", async () => {
    const saleId = await createLegacyCompletedSale();

    const paymentResponse = await addPayment(saleId, 10);

    expect(paymentResponse.status).toBe(200);

    const refundResponse = await addRefund(saleId, {
      amount: 0,
      reason: "Invalid refund",
    });

    expect(refundResponse.status).toBe(400);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.refunds).toHaveLength(0);
    expect(sale?.refundedAmount).toBe("0");
  });

  it("should reject a refund against a draft sale", async () => {
    const createResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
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

    const refundResponse = await addRefund(saleId, {
      amount: 5,
      reason: "Draft refund attempt",
    });

    expect(refundResponse.status).toBe(404);
    expect(refundResponse.body.success).toBe(false);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.status).toBe("draft");
    expect(sale?.refunds).toHaveLength(0);
    expect(sale?.refundedAmount).toBe("0");
  });

  it("does not record a local refund for a PayWay-backed payment", async () => {
    const saleId = await createCompletedSale();

    await Sale.updateOne(
      { _id: saleId, businessId: fixtures.businessId },
      {
        $set: {
          payments: [
            {
              amount: "10.00",
              method: "payway",
              note: null,
              paidAt: new Date(),
              paidBy: null,
              paymentTransactionId: new mongoose.Types.ObjectId(),
            },
          ],
          refundedAmount: "0",
          refunds: [],
        },
      },
    );

    const refundResponse = await addRefund(saleId, {
      amount: 10,
      reason: "Attempted local refund for provider payment",
    });

    expect(refundResponse.status).toBe(409);
    expect(refundResponse.body.success).toBe(false);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.refunds).toHaveLength(0);
    expect(sale?.refundedAmount).toBe("0");
  });
});
