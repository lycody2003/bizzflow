import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import configEnv from "../../../src/configs/env";
import app from "../../..//src/app";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "./sales.test-setup";
import {
  createSalesFixtures,
  cleanupSalesFixtures,
} from "./sales.fixtures";

describe("Sales Integration - Create Draft Sale", () => {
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
    ]);

    await Promise.all([
      mongoose.model("Business").createIndexes(),
      mongoose.model("User").createIndexes(),
      mongoose.model("Category").createIndexes(),
      mongoose.model("Unit").createIndexes(),
      mongoose.model("Product").createIndexes(),
      mongoose.model("InventoryBalance").createIndexes(),
    ]);

    fixtures = await createSalesFixtures();

    const csrfResponse = await request(app)
      .get(`${configEnv.API_BASE_PATH}/csrf/token`);

    expect(csrfResponse.status).toBe(200);

    csrfToken = csrfResponse.body.data.csrfToken;
  });

  afterAll(async () => {
    if (fixtures) {
      await cleanupSalesFixtures(fixtures.businessId, fixtures.userId);
    }

    await disconnectTestDatabase();
  });

  it("creates a draft sale through the HTTP API", async () => {
    const response = await request(app)
      .post(`${configEnv.API_BASE_PATH}/sales`)
      .set("Authorization", `Bearer ${fixtures.accessToken}`)
      .set("Cookie", `csrfToken=${csrfToken}`)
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

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe("Draft sale created.");
    expect(response.body.data).toBeDefined();
    expect(response.body.data.status).toBe("draft");
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0].quantity).toBe(2);
  });
});
