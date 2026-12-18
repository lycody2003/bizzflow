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
import CurrencySettings from "../../../src/models/currency-settings.model";
import BusinessRole from "../../../src/models/business-role.model";
import User from "../../../src/models/user.model";
import Product from "../../../src/models/product.model";
import salesService from "../../../src/services/sales/sales.service";
import purchasesService from "../../../src/services/purchases/purchases.service";
import tokenService from "../../../src/services/auth/token.service";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const endpoint = `${configEnv.API_BASE_PATH}/dashboard/overview`;

function dateKeyInPhnomPenh(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe("Dashboard overview integration", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let today = "";
  let previousDay = "";
  let currentSaleId = "";
  let staffUserId = "";
  let staffRoleId = "";
  let staffAccessToken = "";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures();

    today = dateKeyInPhnomPenh(new Date());
    previousDay = addDays(today, -1);

    const currentSale = await salesService.createDraft(
      owner.businessId,
      owner.userId,
      {
        currency: "USD",
        items: [{ productId: owner.productId, quantity: 2 }],
      },
    );
    currentSaleId = currentSale._id.toString();
    await salesService.completeSale(
      owner.businessId,
      owner.userId,
      currentSaleId,
      { method: "cash" },
    );

    const purchase = await purchasesService.createDraft(
      owner.businessId,
      owner.userId,
      {
        currency: "USD",
        supplier: { name: "Dashboard Supplier" },
        items: [
          {
            productId: owner.productId,
            quantity: 5,
            unitCost: 4,
          },
        ],
      },
    );
    await purchasesService.completePurchase(
      owner.businessId,
      owner.userId,
      purchase._id.toString(),
    );
    await purchasesService.addPayment(
      owner.businessId,
      owner.userId,
      purchase._id.toString(),
      { amount: 10, method: "bank_transfer" },
    );

    const previousSale = await salesService.createDraft(
      owner.businessId,
      owner.userId,
      {
        currency: "USD",
        items: [{ productId: owner.productId, quantity: 1 }],
      },
    );
    await salesService.completeSale(
      owner.businessId,
      owner.userId,
      previousSale._id.toString(),
      { method: "cash" },
    );

    await Sale.collection.updateOne(
      { _id: previousSale._id },
      { $set: { createdAt: new Date(`${previousDay}T04:00:00.000Z`) } },
    );

    await Product.updateOne(
      { _id: owner.productId },
      { $set: { minimumStock: 20 } },
    );

    staffRoleId = new mongoose.Types.ObjectId().toString();
    staffUserId = new mongoose.Types.ObjectId().toString();

    await BusinessRole.create({
      _id: staffRoleId,
      businessId: owner.businessId,
      name: "Dashboard Viewer",
      nameKey: "dashboard viewer",
      permissions: ["sales.view"],
      isActive: true,
    });

    await User.create({
      _id: staffUserId,
      firstName: "Dashboard",
      lastName: "Viewer",
      email: `dashboard-viewer-${staffUserId}@example.com`,
      passwordHash: "test-placeholder",
      businessId: owner.businessId,
      roleId: staffRoleId,
      status: "active",
    });

    staffAccessToken = tokenService.generateAccessToken({
      userId: staffUserId,
      email: `dashboard-viewer-${staffUserId}@example.com`,
    });
  });

  afterAll(async () => {
    try {
      if (owner) {
        await Promise.all([
          Sale.deleteMany({ businessId: owner.businessId }),
          Purchase.deleteMany({ businessId: owner.businessId }),
          PurchaseCounter.deleteMany({ businessId: owner.businessId }),
          CurrencySettings.deleteMany({ businessId: owner.businessId }),
          BusinessRole.deleteMany({ businessId: owner.businessId }),
          User.deleteMany({ _id: staffUserId }),
        ]);
        await cleanupSalesFixtures(owner.businessId, owner.userId);
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function ownerRequest(query: Record<string, string> = {}) {
    return request(app)
      .get(endpoint)
      .query(query)
      .set("Authorization", `Bearer ${owner.accessToken}`);
  }

  it("requires authentication", async () => {
    const response = await request(app).get(endpoint);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("validates the date and currency filters", async () => {
    const invalidDate = await ownerRequest({
      from: "not-a-date",
      to: today,
    });
    expect(invalidDate.status).toBe(422);

    const invalidCalendarDate = await ownerRequest({
      from: "2026-99-99",
      to: today,
    });
    expect(invalidCalendarDate.status).toBe(400);

    const reversed = await ownerRequest({
      from: today,
      to: previousDay,
    });
    expect(reversed.status).toBe(400);

    const invalidCurrency = await ownerRequest({ currency: "EUR" });
    expect(invalidCurrency.status).toBe(422);
  });

  it("requires the dashboard.view permission", async () => {
    const denied = await request(app)
      .get(endpoint)
      .query({ from: today, to: today })
      .set("Authorization", `Bearer ${staffAccessToken}`);

    expect(denied.status).toBe(403);

    await BusinessRole.updateOne(
      { _id: staffRoleId },
      { $set: { permissions: ["dashboard.view"] } },
    );

    const allowed = await request(app)
      .get(endpoint)
      .query({ from: today, to: today })
      .set("Authorization", `Bearer ${staffAccessToken}`);

    expect(allowed.status).toBe(200);
    expect(allowed.body.data.summary.netSales).toBe(20);
  });

  it("defaults to the current 30-day range and selected currency", async () => {
    const response = await ownerRequest();

    expect(response.status).toBe(200);
    expect(response.body.data.range).toMatchObject({
      from: addDays(today, -29),
      to: today,
      currency: "USD",
      timezone: "Asia/Phnom_Penh",
    });
  });

  it("returns period metrics, comparisons and the previous range", async () => {
    const response = await ownerRequest({ from: today, to: today });
    expect(response.status).toBe(200);

    const data = response.body.data;

    expect(data.previousRange).toEqual({
      from: previousDay,
      to: previousDay,
    });

    expect(data.summary).toMatchObject({
      netSales: 20,
      salesOrders: 1,
      itemsSold: 2,
      averageOrderValue: 20,
      grossProfit: 10,
      marginPercent: 50,
      refunds: 0,
      collected: 20,
      salesOutstanding: 0,
      purchasesTotal: 20,
      purchasesOrders: 1,
      purchasesPaid: 10,
      purchasesOutstanding: 10,
      inventoryCostValue: 60,
      inventoryRetailValue: 120,
      inventoryUnits: 12,
      inventoryItemCount: 1,
      lowStockCount: 1,
      outOfStockCount: 0,
    });

    expect(data.comparison.netSales).toEqual({
      previous: 10,
      changePercent: 100,
    });
    expect(data.comparison.salesOrders).toEqual({
      previous: 1,
      changePercent: 0,
    });
    expect(data.comparison.averageOrderValue).toEqual({
      previous: 10,
      changePercent: 100,
    });
    expect(data.comparison.grossProfit).toEqual({
      previous: 5,
      changePercent: 100,
    });
    expect(data.comparison.purchasesTotal).toEqual({
      previous: 0,
      changePercent: null,
    });
    expect(data.comparison.marginPoints).toBe(0);
  });

  it("returns dashboard widgets for the selected period", async () => {
    const response = await ownerRequest({ from: today, to: today });
    expect(response.status).toBe(200);

    const data = response.body.data;

    expect(data.trend).toHaveLength(1);
    expect(data.trend[0]).toMatchObject({
      date: today,
      sales: 20,
      purchases: 20,
      salesOrders: 1,
      salesItems: 2,
      purchaseOrders: 1,
      purchaseItems: 5,
    });
    expect(data.paymentMethods).toEqual([
      { method: "cash", amount: 20, count: 1 },
    ]);
    expect(data.topProducts).toHaveLength(1);
    expect(data.topProducts[0]).toMatchObject({
      name: "Integration Test Product",
      quantitySold: 2,
      revenue: 20,
    });
    expect(data.lowStock).toHaveLength(1);
    expect(data.lowStock[0]).toMatchObject({
      name: "Integration Test Product",
      quantityOnHand: 12,
      minimumStock: 20,
    });

    expect(data.recentActivity).toHaveLength(2);
    expect(data.recentActivity.map((item: any) => item.type).sort()).toEqual([
      "purchase",
      "sale",
    ]);

    const saleActivity = data.recentActivity.find(
      (item: any) => item.type === "sale",
    );
    expect(saleActivity).toMatchObject({
      id: `sale:${currentSaleId}`,
      party: "Walk-in customer",
      amount: 20,
      currency: "USD",
      href: `/sales/${currentSaleId}`,
    });

    const purchaseActivity = data.recentActivity.find(
      (item: any) => item.type === "purchase",
    );
    expect(purchaseActivity).toMatchObject({
      party: "Dashboard Supplier",
      amount: 20,
      currency: "USD",
    });
  });

  it("does not expose the previous period sale in current-period widgets", async () => {
    const response = await ownerRequest({ from: today, to: today });
    const saleActivities = response.body.data.recentActivity.filter(
      (item: any) => item.type === "sale",
    );

    expect(saleActivities).toHaveLength(1);
    expect(saleActivities[0].id).toBe(`sale:${currentSaleId}`);
  });
});
