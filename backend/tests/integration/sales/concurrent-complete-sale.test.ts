import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import configEnv from "../../../src/configs/env";
import app from "../../../src/app";
import Sale from "../../../src/models/sale.model";
import InventoryBalance from "../../../src/models/inventory-balance.model";
import StockMovement from "../../../src/models/stock-movement.model";
import InvoiceCounter from "../../../src/models/invoice-counter.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "./sales.test-setup";
import { createSalesFixtures, cleanupSalesFixtures } from "./sales.fixtures";

describe("Sales Integration - Concurrent Completion", () => {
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
      InventoryBalance.createCollection().catch(() => undefined),
      Sale.createCollection().catch(() => undefined),
      StockMovement.createCollection().catch(() => undefined),
      InvoiceCounter.createCollection().catch(() => undefined),
    ]);

    await Promise.all([
      mongoose.model("Business").ensureIndexes(),
      mongoose.model("User").ensureIndexes(),
      mongoose.model("Category").ensureIndexes(),
      mongoose.model("Unit").ensureIndexes(),
      mongoose.model("Product").ensureIndexes(),
      InventoryBalance.ensureIndexes(),
      Sale.ensureIndexes(),
      StockMovement.ensureIndexes(),
      InvoiceCounter.ensureIndexes(),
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

  it("should prevent overselling when two sales complete concurrently", async () => {
    const headers = {
      Authorization: `Bearer ${fixtures.accessToken}`,
      Cookie: csrfCookie,
      "x-csrf-token": csrfToken,
    };

    // 1. Create two draft sales requesting 7 units each.
    const [createA, createB] = await Promise.all([
      request(app)
        .post(`${configEnv.API_BASE_PATH}/sales`)
        .set(headers)
        .send({
          items: [{ productId: fixtures.productId, quantity: 7 }],
          currency: "USD",
        }),

      request(app)
        .post(`${configEnv.API_BASE_PATH}/sales`)
        .set(headers)
        .send({
          items: [{ productId: fixtures.productId, quantity: 7 }],
          currency: "USD",
        }),
    ]);

    expect(createA.status).toBe(201);
    expect(createB.status).toBe(201);

    const saleAId = createA.body.data._id;
    const saleBId = createB.body.data._id;

    // 2. Confirm initial stock.
    const initialBalance = await InventoryBalance.findOne({
      businessId: fixtures.businessId,
      productId: fixtures.productId,
    });

    expect(initialBalance?.quantityOnHand).toBe(10);

    // 3. Attempt to complete both sales simultaneously.
    const [completeA, completeB] = await Promise.all([
      request(app)
        .post(`${configEnv.API_BASE_PATH}/sales/${saleAId}/complete`)
        .set(headers)
        .send({ method: "cash" }),

      request(app)
        .post(`${configEnv.API_BASE_PATH}/sales/${saleBId}/complete`)
        .set(headers)
        .send({ method: "cash" }),
    ]);

    // 4. Exactly one request should succeed.
    const responses = [completeA, completeB];

    const successfulResponses = responses.filter(
      (response) => response.status === 200,
    );

    const failedResponses = responses.filter(
      (response) => response.status !== 200,
    );

    expect(successfulResponses).toHaveLength(1);
    expect(failedResponses).toHaveLength(1);

    expect(failedResponses[0].status).toBe(409);

    // 5. Verify actual inventory.
    const balanceAfter = await InventoryBalance.findOne({
      businessId: fixtures.businessId,
      productId: fixtures.productId,
    });

    expect(balanceAfter?.quantityOnHand).toBe(3);

    // 6. Verify persisted sale states.
    const sales = await Sale.find({
      businessId: fixtures.businessId,
      _id: { $in: [saleAId, saleBId] },
    });

    expect(sales).toHaveLength(2);

    const completedSales = sales.filter((sale) => sale.status === "completed");

    const draftSales = sales.filter((sale) => sale.status === "draft");

    expect(completedSales).toHaveLength(1);
    expect(draftSales).toHaveLength(1);

    expect(draftSales[0].invoiceNumber).toBeFalsy();
    expect(completedSales[0].invoiceNumber).toBeTruthy();

    // 7. Verify stock movements.
    expect(completedSales[0].payments).toHaveLength(1);
    expect(completedSales[0].payments[0].method).toBe("cash");
    expect(Number(completedSales[0].payments[0].amount)).toBe(
      Number(completedSales[0].grandTotal),
    );

    expect(draftSales[0].payments).toHaveLength(0);
    const movements = await StockMovement.find({
      businessId: fixtures.businessId,
      saleId: { $in: [saleAId, saleBId] },
      type: "sale",
    });

    expect(movements).toHaveLength(1);
    expect(movements[0].quantity).toBe(7);
    expect(movements[0].quantityBefore).toBe(10);
    expect(movements[0].quantityAfter).toBe(3);

    // 8. Verify invoice counter.
    const counter = await InvoiceCounter.findOne({
      businessId: fixtures.businessId,
    });

    expect(counter?.sequence).toBe(1);
  });
});
