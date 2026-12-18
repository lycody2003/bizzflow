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

describe("Sales Integration - Listing", () => {
  let fixtures: Awaited<ReturnType<typeof createSalesFixtures>>;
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

    fixtures = await createSalesFixtures();

    const csrfResponse = await request(app)
      .get(`${configEnv.API_BASE_PATH}/csrf/token`);

    expect(csrfResponse.status).toBe(200);

    csrfToken = csrfResponse.body.data.csrfToken;
  });

  beforeEach(async () => {
    if (!fixtures) return;

    await mongoose.model("Sale").deleteMany({
      businessId: new mongoose.Types.ObjectId(fixtures.businessId),
    });
  });

  afterAll(async () => {
    if (fixtures) {
      await cleanupSalesFixtures(fixtures.businessId, fixtures.userId);
    }

    await disconnectTestDatabase();
  });

  async function createDraftSale(notes?: string) {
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

  async function getSales(query = "") {
    return request(app)
      .get(`${configEnv.API_BASE_PATH}/sales${query}`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`);
  }

  it("returns an empty sales list for a business without sales", async () => {
    const response = await getSales();

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.items).toEqual([]);
    expect(response.body.data.pagination).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it("returns sales with the default pagination", async () => {
    await createDraftSale("Listing test 1");
    await createDraftSale("Listing test 2");

    const response = await getSales();

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.items).toHaveLength(2);
    expect(response.body.data.pagination).toEqual({
      total: 2,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
  });

  it("supports pagination and limit query parameters", async () => {
    await createDraftSale("Pagination test 1");
    await createDraftSale("Pagination test 2");
    await createDraftSale("Pagination test 3");

    const response = await getSales("?page=2&limit=2");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.pagination).toEqual({
      total: 3,
      page: 2,
      limit: 2,
      totalPages: 2,
    });
  });

  it("filters sales by status", async () => {
    await createDraftSale("Draft filter test 1");
    await createDraftSale("Draft filter test 2");

    const response = await getSales("?status=draft");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.items).toHaveLength(2);
    expect(
      response.body.data.items.every(
        (sale: { status: string }) => sale.status === "draft",
      ),
    ).toBe(true);
    expect(response.body.data.pagination.total).toBe(2);
  });
});
