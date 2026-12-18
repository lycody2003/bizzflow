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
import Purchase from "../../../src/models/purchase.model";
import PurchaseCounter from "../../../src/models/purchase-counter.model";
import InventoryBalance from "../../../src/models/inventory-balance.model";
import StockMovement from "../../../src/models/stock-movement.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const endpoint = `${configEnv.API_BASE_PATH}/purchases`;

describe("Purchases integration", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let csrfToken = "";
  let purchaseId = "";
  let secondPurchaseId = "";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures();

    const csrfResponse = await request(app).get(
      `${configEnv.API_BASE_PATH}/csrf/token`,
    );
    expect(csrfResponse.status).toBe(200);
    csrfToken = csrfResponse.body.data.csrfToken;
  });

  afterAll(async () => {
    try {
      if (owner) {
        await Promise.all([
          Purchase.deleteMany({ businessId: owner.businessId }),
          PurchaseCounter.deleteMany({ businessId: owner.businessId }),
        ]);
        await cleanupSalesFixtures(owner.businessId, owner.userId);
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function authenticatedRequest(
    method: "get" | "post" | "patch" | "delete",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const req = request(app)
      [method](`${endpoint}${path}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    if (method !== "get") {
      req
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? req.send(body) : req;
  }

  function draftBody(overrides: Record<string, unknown> = {}) {
    return {
      supplier: {
        name: "Acme Supplies",
        phone: "012345678",
        email: "supplier@example.com",
        address: "Phnom Penh",
      },
      supplierInvoiceNumber: "SUP-1001",
      currency: "USD",
      items: [
        {
          productId: owner.productId,
          quantity: 5,
          unitCost: "4.50",
        },
      ],
      notes: "Restock low stock items",
      ...overrides,
    };
  }

  it("rejects unauthenticated access", async () => {
    const response = await request(app).get(endpoint);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("validates an empty purchase draft", async () => {
    const response = await authenticatedRequest("post", "", {
      currency: "USD",
      items: [],
    });

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
  });

  it("creates a purchase draft with supplier details and calculated totals", async () => {
    const response = await authenticatedRequest("post", "", draftBody());

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    purchaseId = response.body.data._id;

    expect(response.body.data).toMatchObject({
      status: "draft",
      purchaseNumber: null,
      currency: "USD",
      subtotal: "22.50",
      discountAmount: "0.00",
      grandTotal: "22.50",
      supplierInvoiceNumber: "SUP-1001",
    });

    expect(response.body.data.supplier).toMatchObject({
      name: "Acme Supplies",
      phone: "012345678",
    });

    expect(response.body.data.items[0]).toMatchObject({
      productName: "Integration Test Product",
      quantity: 5,
      unitCost: "4.50",
      lineSubtotal: "22.50",
      lineTotal: "22.50",
    });
  });

  it("lists and searches purchases", async () => {
    const bySupplier = await authenticatedRequest(
      "get",
      "?search=Acme&status=draft",
    );

    expect(bySupplier.status).toBe(200);
    expect(bySupplier.body.data.pagination.total).toBe(1);
    expect(bySupplier.body.data.items[0]._id).toBe(purchaseId);

    const byNumber = await authenticatedRequest(
      "get",
      "?search=SUP-1001",
    );
    expect(byNumber.status).toBe(200);
    expect(byNumber.body.data.items).toHaveLength(1);
  });

  it("updates a draft and recalculates its totals", async () => {
    const response = await authenticatedRequest("patch", `/${purchaseId}`, {
      supplier: { name: "Acme Supply Co." },
      items: [
        {
          productId: owner.productId,
          quantity: 6,
          unitCost: "4.50",
        },
      ],
      discount: { type: "fixed", value: "2.00" },
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      subtotal: "27.00",
      discountAmount: "2.00",
      grandTotal: "25.00",
    });
    expect(response.body.data.supplier.name).toBe("Acme Supply Co.");
  });

  it("completes the purchase, increases stock and records a purchase movement", async () => {
    const response = await authenticatedRequest(
      "post",
      `/${purchaseId}/complete`,
      {},
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: "completed",
      purchaseNumber: "PO-000001",
    });
    expect(response.body.data.receivedAt).toBeTruthy();

    const balance = await InventoryBalance.findOne({
      businessId: owner.businessId,
      productId: owner.productId,
    }).lean();

    expect(balance?.quantityOnHand).toBe(16);

    const movement = await StockMovement.findOne({
      businessId: owner.businessId,
      purchaseId,
    }).lean();

    expect(movement).toMatchObject({
      type: "purchase",
      quantity: 6,
      quantityBefore: 10,
      quantityAfter: 16,
    });
  });

  it("does not allow a completed purchase to be updated or completed again", async () => {
    const update = await authenticatedRequest("patch", `/${purchaseId}`, {
      notes: "Should not update",
    });
    expect(update.status).toBe(400);

    const completeAgain = await authenticatedRequest(
      "post",
      `/${purchaseId}/complete`,
      {},
    );
    expect(completeAgain.status).toBe(404);
  });

  it("records supplier payments up to the outstanding balance", async () => {
    const payment = await authenticatedRequest(
      "post",
      `/${purchaseId}/payments`,
      {
        amount: 10,
        method: "cash",
        note: "Part payment",
      },
    );

    expect(payment.status).toBe(200);
    expect(payment.body.data.payments).toHaveLength(1);
    expect(payment.body.data.payments[0]).toMatchObject({
      amount: "10",
      method: "cash",
    });

    const overpayment = await authenticatedRequest(
      "post",
      `/${purchaseId}/payments`,
      {
        amount: 16,
        method: "bank_transfer",
      },
    );

    expect(overpayment.status).toBe(400);

    const finalPayment = await authenticatedRequest(
      "post",
      `/${purchaseId}/payments`,
      {
        amount: 15,
        method: "bank_transfer",
      },
    );

    expect(finalPayment.status).toBe(200);
    expect(finalPayment.body.data.payments).toHaveLength(2);

    const extraPayment = await authenticatedRequest(
      "post",
      `/${purchaseId}/payments`,
      {
        amount: 1,
        method: "cash",
      },
    );

    expect(extraPayment.status).toBe(400);
  });

  it("rejects cancellation after supplier payments have been recorded", async () => {
    const response = await authenticatedRequest(
      "post",
      `/${purchaseId}/cancel`,
      { reason: "Wrong supplier bill" },
    );

    expect(response.status).toBe(409);
    expect(response.body.message).toBe(
      "This purchase has supplier payments recorded and cannot be cancelled.",
    );

    const balance = await InventoryBalance.findOne({
      businessId: owner.businessId,
      productId: owner.productId,
    }).lean();

    expect(balance?.quantityOnHand).toBe(16);
  });

  it("creates and completes an unpaid purchase for cancellation tests", async () => {
    const created = await authenticatedRequest(
      "post",
      "",
      draftBody({
        supplier: { name: "Second Supplier" },
        items: [
          {
            productId: owner.productId,
            quantity: 4,
            unitCost: "4.50",
          },
        ],
      }),
    );

    expect(created.status).toBe(201);
    secondPurchaseId = created.body.data._id;

    const completed = await authenticatedRequest(
      "post",
      `/${secondPurchaseId}/complete`,
      {},
    );

    expect(completed.status).toBe(200);
    expect(completed.body.data.purchaseNumber).toBe("PO-000002");

    const balance = await InventoryBalance.findOne({
      businessId: owner.businessId,
      productId: owner.productId,
    }).lean();

    expect(balance?.quantityOnHand).toBe(20);
  });

  it("requires a cancellation reason", async () => {
    const response = await authenticatedRequest(
      "post",
      `/${secondPurchaseId}/cancel`,
      {},
    );

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
  });

  it("cancels an unpaid completed purchase and reverses its stock", async () => {
    const response = await authenticatedRequest(
      "post",
      `/${secondPurchaseId}/cancel`,
      { reason: "Wrong supplier bill" },
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: "cancelled",
      cancellationReason: "Wrong supplier bill",
    });

    const balance = await InventoryBalance.findOne({
      businessId: owner.businessId,
      productId: owner.productId,
    }).lean();

    expect(balance?.quantityOnHand).toBe(16);

    const returnMovement = await StockMovement.findOne({
      businessId: owner.businessId,
      purchaseId: secondPurchaseId,
      type: "purchase_return",
    }).lean();

    expect(returnMovement).toMatchObject({
      quantity: 4,
      quantityBefore: 20,
      quantityAfter: 16,
    });
  });

  it("records a full KHR supplier payment without rounding or step errors", async () => {
    const created = await authenticatedRequest(
      "post",
      "",
      draftBody({
        supplier: { name: "KHR Supplier" },
        currency: "KHR",
        items: [
          {
            productId: owner.productId,
            quantity: 7,
            unitCost: 80000,
          },
        ],
      }),
    );

    expect(created.status).toBe(201);
    expect(created.body.data.grandTotal).toBe("560000");

    const completed = await authenticatedRequest(
      "post",
      `/${created.body.data._id}/complete`,
      {},
    );

    expect(completed.status).toBe(200);
    expect(completed.body.data.purchaseNumber).toBe("PO-000003");
    expect(completed.body.data.grandTotal).toBe("560000");

    const payment = await authenticatedRequest(
      "post",
      `/${created.body.data._id}/payments`,
      {
        amount: 560000,
        method: "bank_transfer",
      },
    );

    expect(payment.status).toBe(200);
    expect(payment.body.data.payments).toHaveLength(1);
    expect(payment.body.data.payments[0]).toMatchObject({
      amount: "560000",
      method: "bank_transfer",
    });
  });

  it("deletes a draft purchase and returns 404 for it afterwards", async () => {
    const created = await authenticatedRequest("post", "", draftBody());
    expect(created.status).toBe(201);
    secondPurchaseId = created.body.data._id;

    const deleted = await authenticatedRequest(
      "delete",
      `/${secondPurchaseId}`,
    );
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.deleted).toBe(true);

    const fetched = await authenticatedRequest(
      "get",
      `/${secondPurchaseId}`,
    );
    expect(fetched.status).toBe(404);
  });

  it("isolates purchases by business", async () => {
    const other = await createSalesFixtures();
    const token = other.accessToken;

    try {
      const response = await request(app)
        .get(`${endpoint}/${purchaseId}`)
        .set("Authorization", `Bearer ${token}`);

      expect(response.status).toBe(404);
    } finally {
      await Purchase.deleteMany({ businessId: other.businessId });
      await PurchaseCounter.deleteMany({ businessId: other.businessId });
      await cleanupSalesFixtures(other.businessId, other.userId);
    }
  });
});
