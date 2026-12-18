import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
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
import {
  createSalesFixtures,
  cleanupSalesFixtures,
} from "./sales.fixtures";

describe("Sales Integration - Cancellation", () => {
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
      mongoose.model("InvoiceCounter").createCollection(),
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
      mongoose.model("InvoiceCounter").ensureIndexes(),
    ]);

    fixtures = await createSalesFixtures();

    const csrfResponse = await request(app)
      .get(`${configEnv.API_BASE_PATH}/csrf/token`);

    expect(csrfResponse.status).toBe(200);

    csrfToken = csrfResponse.body.data.csrfToken;
    csrfCookie = `csrfToken=${csrfToken}`;
  });

  beforeEach(async () => {
    if (!fixtures) return;

    await InventoryBalance.updateOne(
      {
        businessId: fixtures.businessId,
        productId: fixtures.productId,
      },
      {
        $set: {
          quantityOnHand: 10,
        },
      },
    );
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

  async function createSale(quantity = 1) {
    const createResponse = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({
        items: [
          {
            productId: fixtures.productId,
            quantity,
          },
        ],
        currency: "USD",
      });

    expect(createResponse.status).toBe(201);

    return createResponse.body.data._id;
  }

  async function completeSale(saleId: string) {
    const response = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/complete`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({ method: "cash" });

    expect(response.status).toBe(200);

    return response;
  }

  async function createLegacyCompletedSale(quantity = 1) {
    const saleId = await createSale(quantity);

    await completeSale(saleId);

    await Sale.updateOne(
      { _id: saleId, businessId: fixtures.businessId },
      { $set: { payments: [], refundedAmount: "0", refunds: [] } },
    );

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

  async function addRefund(saleId: string, amount: number) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/refunds`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({
        amount,
        reason: "Refund before cancellation",
      });
  }

  async function cancelSale(saleId: string, reason: string) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/sales/${saleId}/cancel`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", csrfCookie)
      .set("x-csrf-token", csrfToken)
      .send({ reason });
  }

  async function getInventory() {
    return InventoryBalance.findOne({
      businessId: fixtures.businessId,
      productId: fixtures.productId,
    }).lean();
  }

  it("should cancel a fully refunded sale and restore inventory", async () => {
    const inventoryBeforeSale = await getInventory();

    expect(inventoryBeforeSale?.quantityOnHand).toBe(10);

    const saleId = await createLegacyCompletedSale(1);

    const inventoryAfterCompletion = await getInventory();

    expect(inventoryAfterCompletion?.quantityOnHand).toBe(9);

    const paymentResponse = await addPayment(saleId, 10);

    expect(paymentResponse.status).toBe(200);

    const refundResponse = await addRefund(saleId, 10);

    expect(refundResponse.status).toBe(200);

    const cancelResponse = await cancelSale(
      saleId,
      "Customer order cancelled",
    );

    expect(cancelResponse.status).toBe(200);
    expect(cancelResponse.body.success).toBe(true);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.status).toBe("cancelled");
    expect(sale?.cancellationReason).toBe(
      "Customer order cancelled",
    );
    expect(sale?.cancelledBy?.toString()).toBe(fixtures.userId);
    expect(sale?.cancelledAt).toBeTruthy();
    expect(sale?.refundedAmount).toBe("10");

    const inventoryAfterCancellation = await getInventory();

    expect(inventoryAfterCancellation?.quantityOnHand).toBe(10);

    const movement = await StockMovement.findOne({
      businessId: fixtures.businessId,
      saleId,
      type: "sale_restore",
    }).lean();

    expect(movement).toBeTruthy();
    expect(movement?.quantity).toBe(1);
    expect(movement?.quantityBefore).toBe(9);
    expect(movement?.quantityAfter).toBe(10);
    expect(movement?.performedBy.toString()).toBe(fixtures.userId);
  });

  it("should reject cancellation when payment has not been fully refunded", async () => {
    const saleId = await createLegacyCompletedSale(1);

    const paymentResponse = await addPayment(saleId, 10);

    expect(paymentResponse.status).toBe(200);

    const cancelResponse = await cancelSale(
      saleId,
      "Attempt without refund",
    );

    expect(cancelResponse.status).toBe(409);
    expect(cancelResponse.body.success).toBe(false);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.status).toBe("completed");
    expect(sale?.cancellationReason).toBeNull();
    expect(sale?.cancelledAt).toBeNull();

    const inventory = await getInventory();

    expect(inventory?.quantityOnHand).toBe(9);

    const movement = await StockMovement.findOne({
      businessId: fixtures.businessId,
      saleId,
      type: "sale_restore",
    });

    expect(movement).toBeNull();
  });

  it("should reject cancellation of a draft sale", async () => {
    const saleId = await createSale(1);

    const cancelResponse = await cancelSale(
      saleId,
      "Cancel draft sale",
    );

    expect(cancelResponse.status).toBe(404);
    expect(cancelResponse.body.success).toBe(false);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.status).toBe("draft");

    const inventory = await getInventory();

    expect(inventory?.quantityOnHand).toBe(10);

    const movement = await StockMovement.findOne({
      businessId: fixtures.businessId,
      saleId,
      type: "sale_restore",
    });

    expect(movement).toBeNull();
  });

  it("should reject cancellation without a reason", async () => {
    const saleId = await createSale(1);

    await completeSale(saleId);

    const cancelResponse = await cancelSale(saleId, " ");

    expect(cancelResponse.status).toBe(422);

    const sale = await Sale.findOne({
      _id: saleId,
      businessId: fixtures.businessId,
    });

    expect(sale?.status).toBe("completed");

    const inventory = await getInventory();

    expect(inventory?.quantityOnHand).toBe(9);
  });
});
