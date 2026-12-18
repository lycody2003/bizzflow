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

describe("Sales Integration - Payments", () => {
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

    // Simulate a historical completed sale without payment records.
    await Sale.updateOne(
      { _id: saleId, businessId: fixtures.businessId },
      { $set: { payments: [], refundedAmount: "0", refunds: [] } },
    );

    return saleId;
  }

  async function addPayment(
    saleId: string,
    payment: {
      amount: string | number;
      method: "cash" | "bank_transfer" | "other";
      note?: string;
    },
  ) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/payments`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send(payment);
  }

  it("should add a payment to a completed sale", async () => {
    const saleId = await createCompletedSale();

    const response = await addPayment(saleId, {
      amount: 5,
      method: "cash",
      note: "Partial payment",
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale).toBeTruthy();
    expect(sale?.payments).toHaveLength(1);
    expect(sale?.payments[0].amount).toBe("5");
    expect(sale?.payments[0].method).toBe("cash");
    expect(sale?.payments[0].note).toBe("Partial payment");
    expect(sale?.payments[0].paidBy.toString()).toBe(
      fixtures.userId,
    );
  });

  it("should reject payment exceeding outstanding balance", async () => {
    const saleId = await createCompletedSale();

    const response = await addPayment(saleId, {
      amount: 11,
      method: "cash",
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.payments).toHaveLength(0);
  });

  it("should reject payment for a draft sale", async () => {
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

    const response = await addPayment(saleId, {
      amount: 5,
      method: "cash",
    });

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.status).toBe("draft");
    expect(sale?.payments).toHaveLength(0);
  });
});
