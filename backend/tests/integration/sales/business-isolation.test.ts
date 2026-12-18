import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import configEnv from "../../../src/configs/env";
import app from "../../../src/app";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "./sales.test-setup";
import {
  createSalesFixtures,
  cleanupSalesFixtures,
} from "./sales.fixtures";

describe("Sales Integration - Business Isolation", () => {
  let businessA: Awaited<ReturnType<typeof createSalesFixtures>>;
  let businessB: Awaited<ReturnType<typeof createSalesFixtures>>;
  let csrfToken = "";

  beforeAll(async () => {
    await connectTestDatabase();

    await Promise.all([
      mongoose.model("Business").createCollection().catch(() => undefined),
      mongoose.model("User").createCollection().catch(() => undefined),
      mongoose.model("Category").createCollection().catch(() => undefined),
      mongoose.model("Unit").createCollection().catch(() => undefined),
      mongoose.model("Product").createCollection().catch(() => undefined),
      mongoose.model("InventoryBalance").createCollection().catch(() => undefined),
      mongoose.model("Sale").createCollection().catch(() => undefined),
    ]);

    await Promise.all([
      mongoose.model("Business").createIndexes(),
      mongoose.model("User").createIndexes(),
      mongoose.model("Category").createIndexes(),
      mongoose.model("Unit").createIndexes(),
      mongoose.model("Product").createIndexes(),
      mongoose.model("InventoryBalance").createIndexes(),
      mongoose.model("Sale").createIndexes(),
    ]);

    businessA = await createSalesFixtures();
    businessB = await createSalesFixtures();

    const csrfResponse = await request(app)
      .get(`${configEnv.API_BASE_PATH}/csrf/token`);

    expect(csrfResponse.status).toBe(200);

    csrfToken = csrfResponse.body.data.csrfToken;
  });

  beforeEach(async () => {
    if (!businessA || !businessB) return;

    await mongoose.model("Sale").deleteMany({
      businessId: {
        $in: [
          new mongoose.Types.ObjectId(businessA.businessId),
          new mongoose.Types.ObjectId(businessB.businessId),
        ],
      },
    });
  });

  afterAll(async () => {
    if (businessA) {
      await cleanupSalesFixtures(businessA.businessId, businessA.userId);
    }

    if (businessB) {
      await cleanupSalesFixtures(businessB.businessId, businessB.userId);
    }

    await disconnectTestDatabase();
  });

  async function createDraftSale(
    fixtures: typeof businessA,
    notes: string,
  ) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send({
        items: [
          {
            productId: fixtures.productId,
            quantity: 1,
          },
        ],
        currency: "USD",
        notes,
      });
  }

  async function getSales(fixtures: typeof businessA) {
    return request(app)
      .get(`${configEnv.API_BASE_PATH}/sales`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`);
  }

  async function getSaleById(
    fixtures: typeof businessA,
    saleId: string,
  ) {
    return request(app)
      .get(`${configEnv.API_BASE_PATH}/sales/${saleId}`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`);
  }

  it("isolates sales lists between businesses", async () => {
    await createDraftSale(businessA, "Business A sale 1");
    await createDraftSale(businessA, "Business A sale 2");
    await createDraftSale(businessB, "Business B sale 1");

    const responseA = await getSales(businessA);
    const responseB = await getSales(businessB);

    expect(responseA.status).toBe(200);
    expect(responseB.status).toBe(200);

    expect(responseA.body.data.items).toHaveLength(2);
    expect(responseB.body.data.items).toHaveLength(1);

    expect(responseA.body.data.items.every(
      (sale: { businessId: string }) =>
        sale.businessId === businessA.businessId,
    )).toBe(true);

    expect(responseB.body.data.items.every(
      (sale: { businessId: string }) =>
        sale.businessId === businessB.businessId,
    )).toBe(true);
  });

  it("prevents one business from accessing another business sale", async () => {
    const saleResponse = await createDraftSale(
      businessB,
      "Private Business B sale",
    );

    expect(saleResponse.status).toBe(201);

    const saleId = saleResponse.body.data._id;

    const response = await getSaleById(businessA, saleId);

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
  });
});
