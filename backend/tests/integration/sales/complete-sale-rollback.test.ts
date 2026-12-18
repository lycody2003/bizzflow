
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
import {
  createSalesFixtures,
  cleanupSalesFixtures,
} from "./sales.fixtures";

describe("Sales Integration - Complete Sale Rollback", () => {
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
      InventoryBalance.createCollection(),
      Sale.createCollection(),
      StockMovement.createCollection(),
      InvoiceCounter.createCollection(),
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

  it("should rollback all changes, including payment, when inventory is insufficient", async () => {
    // 1. Reduce inventory to 1 unit
    await InventoryBalance.updateOne(
      {
        businessId: fixtures.businessId,
        productId: fixtures.productId,
      },
      {
        $set: {
          quantityOnHand: 1,
        },
      },
    );

    // 2. Create a draft sale requesting 2 units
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
    expect(createResponse.body.data.status).toBe("draft");

    const saleId = createResponse.body.data._id;

    // 3. Verify initial state before completing
    const initialBalance = await InventoryBalance.findOne({
      businessId: fixtures.businessId,
      productId: fixtures.productId,
    });

    expect(initialBalance?.quantityOnHand).toBe(1);

    const initialCounter = await InvoiceCounter.findOne({
      businessId: fixtures.businessId,
    });

    expect(initialCounter?.sequence).toBe(0);

    // 4. Attempt to complete sale with insufficient stock
    const completeResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/complete`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({
        method: "cash",
      });

    expect(completeResponse.status).toBe(409);
    expect(completeResponse.body.success).toBe(false);

    // 5. Inventory must remain unchanged
    const balanceAfterFailure = await InventoryBalance.findOne({
      businessId: fixtures.businessId,
      productId: fixtures.productId,
    });

    expect(balanceAfterFailure?.quantityOnHand).toBe(1);

    // 6. Sale must remain a draft without payment
    const saleAfterFailure = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(saleAfterFailure?.status).toBe("draft");
    expect(saleAfterFailure?.invoiceNumber).toBeFalsy();
    expect(saleAfterFailure?.payments).toHaveLength(0);

    // 7. Invoice counter must not be consumed
    const counterAfterFailure = await InvoiceCounter.findOne({
      businessId: fixtures.businessId,
    });

    expect(counterAfterFailure?.sequence).toBe(0);

    // 8. No stock movement should be created
    const movementCount = await StockMovement.countDocuments({
      businessId: fixtures.businessId,
      saleId: saleAfterFailure?._id,
      type: "sale",
    });

    expect(movementCount).toBe(0);
  });
});
