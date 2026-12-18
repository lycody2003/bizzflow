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
import Sale from "../../../src/models/sale.model";
import Purchase from "../../../src/models/purchase.model";
import PurchaseCounter from "../../../src/models/purchase-counter.model";
import Product from "../../../src/models/product.model";
import CurrencySettings from "../../../src/models/currency-settings.model";
import salesService from "../../../src/services/sales/sales.service";
import purchasesService from "../../../src/services/purchases/purchases.service";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const endpoint = `${configEnv.API_BASE_PATH}/reports`;

describe("Reports integration", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let saleId = "";
  let purchaseId = "";
  let from = "";
  let to = "";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures();

    const year = new Date().getUTCFullYear();
    from = `${year}-01-01`;
    to = `${year}-12-31`;

    const sale = await salesService.createDraft(
      owner.businessId,
      owner.userId,
      {
        currency: "USD",
        items: [{ productId: owner.productId, quantity: 2 }],
      },
    );
    saleId = sale._id.toString();
    await salesService.completeSale(
      owner.businessId,
      owner.userId,
      saleId,
      { method: "cash" },
    );

    const purchase = await purchasesService.createDraft(
      owner.businessId,
      owner.userId,
      {
        currency: "USD",
        supplier: { name: "Report Supplier" },
        items: [
          {
            productId: owner.productId,
            quantity: 5,
            unitCost: 4,
          },
        ],
      },
    );
    purchaseId = purchase._id.toString();
    await purchasesService.completePurchase(
      owner.businessId,
      owner.userId,
      purchaseId,
    );
    await purchasesService.addPayment(
      owner.businessId,
      owner.userId,
      purchaseId,
      { amount: 10, method: "bank_transfer" },
    );

    await Product.updateOne(
      { _id: owner.productId },
      { $set: { minimumStock: 20 } },
    );
  });

  afterAll(async () => {
    try {
      if (owner) {
        await Promise.all([
          Sale.deleteMany({ businessId: owner.businessId }),
          Purchase.deleteMany({ businessId: owner.businessId }),
          PurchaseCounter.deleteMany({ businessId: owner.businessId }),
          CurrencySettings.deleteMany({ businessId: owner.businessId }),
        ]);
        await cleanupSalesFixtures(owner.businessId, owner.userId);
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function reportRequest(query: Record<string, string>) {
    return request(app)
      .get(endpoint)
      .query(query)
      .set("Authorization", `Bearer ${owner.accessToken}`);
  }

  it("rejects unauthenticated access", async () => {
    const response = await request(app).get(endpoint);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("validates the date format and currency", async () => {
    const invalidDate = await reportRequest({
      from: "18-12-2026",
      to,
      currency: "USD",
    });
    expect(invalidDate.status).toBe(422);
    expect(invalidDate.body.success).toBe(false);

    const invalidCurrency = await reportRequest({
      from,
      to,
      currency: "EUR",
    });
    expect(invalidCurrency.status).toBe(422);
    expect(invalidCurrency.body.success).toBe(false);
  });

  it("returns the complete report for the selected range and currency", async () => {
    const response = await reportRequest({
      from,
      to,
      currency: "USD",
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const report = response.body.data;

    expect(report.range).toMatchObject({
      from,
      to,
      currency: "USD",
    });
    expect(report.range.timezone).toBeTruthy();

    expect(report.sales).toMatchObject({
      grossRevenue: 20,
      refunds: 0,
      netRevenue: 20,
      orders: 1,
      itemsSold: 2,
      averageOrderValue: 20,
      collected: 20,
      outstanding: 0,
      estimatedCostOfGoods: 10,
      estimatedGrossProfit: 10,
      estimatedMarginPercent: 50,
    });

    expect(report.purchases).toMatchObject({
      total: 20,
      orders: 1,
      units: 5,
      averageOrderValue: 20,
      paid: 10,
      outstanding: 10,
    });

    expect(report.inventory).toMatchObject({
      costValue: 65,
      retailValue: 130,
      units: 13,
      itemCount: 1,
      lowStockCount: 1,
      outOfStockCount: 0,
    });

    expect(report.topProducts[0]).toMatchObject({
      name: "Integration Test Product",
      quantitySold: 2,
      revenue: 20,
    });

    expect(report.topCustomers[0]).toMatchObject({
      customerId: null,
      name: "Walk-in customer",
      orders: 1,
      revenue: 20,
    });

    expect(report.paymentMethods).toEqual([
      { method: "cash", amount: 20, count: 1 },
    ]);

    expect(report.topSuppliers[0]).toMatchObject({
      supplierName: "Report Supplier",
      orders: 1,
      total: 20,
      paid: 10,
    });

    expect(report.lowStock[0]).toMatchObject({
      productId: owner.productId,
      quantityOnHand: 13,
      minimumStock: 20,
      currency: "USD",
    });

    const expectedDays =
      Math.floor(
        (Date.parse(`${to}T00:00:00.000Z`) -
          Date.parse(`${from}T00:00:00.000Z`)) /
          86_400_000,
      ) + 1;

    expect(report.trend).toHaveLength(expectedDays);
    expect(
      report.trend.some(
        (day: { sales: number; purchases: number }) =>
          day.sales === 20 && day.purchases === 20,
      ),
    ).toBe(true);
  });

  it("returns empty values for a range without transactions", async () => {
    const response = await reportRequest({
      from: "2099-01-01",
      to: "2099-01-31",
      currency: "USD",
    });

    expect(response.status).toBe(200);
    expect(response.body.data.sales.orders).toBe(0);
    expect(response.body.data.sales.grossRevenue).toBe(0);
    expect(response.body.data.purchases.orders).toBe(0);
    expect(response.body.data.topProducts).toEqual([]);
    expect(response.body.data.trend).toHaveLength(31);
  });

  it("rejects a reversed date range", async () => {
    const response = await reportRequest({
      from: "2026-12-31",
      to: "2026-01-01",
      currency: "USD",
    });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      "Report start date cannot be after the end date.",
    );
  });

  it("rejects date ranges longer than 366 days", async () => {
    const response = await reportRequest({
      from: "2020-01-01",
      to: "2026-12-31",
      currency: "USD",
    });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain(
      "Report date range cannot exceed 366 days.",
    );
  });

  it("supports the KHR report currency and default 30-day range", async () => {
    const response = await reportRequest({ currency: "KHR" });

    expect(response.status).toBe(200);
    expect(response.body.data.range.currency).toBe("KHR");
    expect(response.body.data.sales.grossRevenue).toBe(0);
    expect(response.body.data.purchases.total).toBe(0);
    expect(response.body.data.trend).toHaveLength(30);
  });
});
