
import { describe, it, expect, beforeAll, afterAll } from "vitest";

import request from "supertest";
import mongoose from "mongoose";
import configEnv from "../../../src/configs/env";
import app from "../../../src/app";
import Sale from "../../../src/models/sale.model";
import InventoryBalance from "../../../src/models/inventory-balance.model";
import StockMovement from "../../../src/models/stock-movement.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "./sales.test-setup";
import { createSalesFixtures, cleanupSalesFixtures } from "./sales.fixtures";

describe("Sales Integration - Complete Sale", () => {
  let fixtures: Awaited<ReturnType<typeof createSalesFixtures>>;
  let csrfToken: string;
  let csrfCookie: string;

  let saleId: string;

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
      StockMovement.createCollection(),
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

  it("should complete a draft sale, record full cash payment, and deduct inventory", async () => {
    // 1. Create draft sale
    const createResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({
        items: [
          {
            productId: fixtures.productId,
            quantity: 2,
          },
        ],
        currency: "USD",
      });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.success).toBe(true);
    expect(createResponse.body.data.status).toBe("draft");

    saleId = createResponse.body.data._id;

    // 2. Inventory must not change when creating a draft
    let balance = await InventoryBalance.findOne({
      businessId: fixtures.businessId,
      productId: fixtures.productId,
    });

    expect(balance?.quantityOnHand).toBe(10);

    // 3. Complete sale with full cash payment
    const completeResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/complete`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({
        method: "cash",
      });

    expect(completeResponse.status).toBe(200);
    expect(completeResponse.body.success).toBe(true);
    expect(completeResponse.body.data.status).toBe("completed");
    expect(completeResponse.body.data.invoiceNumber).toBeTruthy();

    // 4. Verify inventory deduction
    balance = await InventoryBalance.findOne({
      businessId: fixtures.businessId,
      productId: fixtures.productId,
    });

    expect(balance?.quantityOnHand).toBe(8);

    // 5. Verify sale and payment persisted
    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.status).toBe("completed");
    expect(sale?.invoiceNumber).toBeTruthy();
    expect(sale?.payments).toHaveLength(1);
    expect(sale?.payments[0].method).toBe("cash");
    expect(Number(sale?.payments[0].amount)).toBe(
      Number(sale?.grandTotal),
    );

    // 6. Verify stock movement
    const movement = await StockMovement.findOne({
      businessId: fixtures.businessId,
      saleId: sale?._id,
      type: "sale",
    });

    expect(movement).toBeTruthy();
    expect(movement?.quantity).toBe(2);
    expect(movement?.quantityBefore).toBe(10);
    expect(movement?.quantityAfter).toBe(8);
  });
});
