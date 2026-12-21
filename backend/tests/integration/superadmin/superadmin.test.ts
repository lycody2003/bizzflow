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
import BusinessRole from "../../../src/models/business-role.model";
import BusinessSubscription from "../../../src/models/business-subscription.model";
import SubscriptionPlan from "../../../src/models/subscription-plan.model";
import SuperAdmin from "../../../src/models/super-admin.model";
import SuperAdminRefreshToken from "../../../src/models/super-admin-refresh-token.model";
import User from "../../../src/models/user.model";
import passwordService from "../../../src/services/auth/password.service";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const api = configEnv.API_BASE_PATH;
const adminEmail = "superadmin-integration@example.com";
const adminPassword = "SuperAdminIntegration123!";
const futureDate = new Date(Date.now() + 30 * 86_400_000)
  .toISOString()
  .slice(0, 10);

describe("SuperAdmin plans, subscriptions and privacy", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let admin: any;
  let adminToken = "";
  let csrfToken = "";
  let staffRole: any;
  let planId = "";
  let firstStaffId = "";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures();

    const csrfResponse = await request(app).get(`${api}/csrf/token`);
    csrfToken = csrfResponse.body.data.csrfToken;

    admin = await SuperAdmin.create({
      firstName: "BizzFlow",
      lastName: "Admin",
      email: adminEmail,
      passwordHash: await passwordService.hashPassword(adminPassword),
      status: "active",
    });

    staffRole = await BusinessRole.create({
      businessId: owner.businessId,
      name: "Plan Sales Viewer",
      nameKey: "plan sales viewer",
      permissions: ["sales.view"],
      isActive: true,
    });

    const loginResponse = await request(app)
      .post(`${api}/superadmin/auth/login`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send({ email: adminEmail, password: adminPassword });

    expect(loginResponse.status).toBe(200);
    adminToken = loginResponse.body.data.accessToken;
  });

  afterAll(async () => {
    try {
      if (owner) {
        await Promise.all([
          BusinessSubscription.deleteMany({
            businessId: owner.businessId,
          }),
          BusinessRole.deleteMany({ businessId: owner.businessId }),
          User.deleteMany({
            businessId: owner.businessId,
            _id: { $ne: owner.userId },
          }),
        ]);

        await cleanupSalesFixtures(owner.businessId, owner.userId);
      }

      if (planId) {
        await SubscriptionPlan.deleteMany({
          name: { $in: ["Starter POS", "Broken Plan"] },
        });
      }

      if (admin) {
        await SuperAdminRefreshToken.deleteMany({ adminId: admin._id });
        await SuperAdmin.deleteOne({ _id: admin._id });
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function adminRequest(
    method: "get" | "post" | "put" | "patch" | "delete",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const requestBuilder = request(app)
      [method](`${api}/superadmin${path}`)
      .set("Authorization", `Bearer ${adminToken}`);

    if (method !== "get") {
      requestBuilder
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? requestBuilder.send(body) : requestBuilder;
  }

  function ownerRequest(
    method: "get" | "post" | "put" | "patch" | "delete",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const requestBuilder = request(app)
      [method](`${api}${path}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    if (method !== "get") {
      requestBuilder
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? requestBuilder.send(body) : requestBuilder;
  }

  it("authenticates super admins separately from business users", async () => {
    const invalid = await request(app)
      .post(`${api}/superadmin/auth/login`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send({ email: adminEmail, password: "WrongPassword123!" });

    expect(invalid.status).toBe(401);

    const me = await adminRequest("get", "/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data).toMatchObject({
      id: String(admin._id),
      email: adminEmail,
      firstName: "BizzFlow",
      lastName: "Admin",
      status: "active",
    });
    expect(me.body.data).not.toHaveProperty("passwordHash");
  });

  it("does not allow admin tokens into business POS APIs", async () => {
    const blockedPaths = [
      "/sales",
      "/products",
      "/dashboard/overview",
      "/staff",
      "/reports",
      "/businesses/me",
    ];

    for (const path of blockedPaths) {
      const response = await request(app)
        .get(`${api}${path}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(response.status, path).toBe(401);
      expect(response.body.success).toBe(false);
    }
  });

  it("does not allow business tokens into the SuperAdmin API", async () => {
    const plans = await ownerRequest("get", "/superadmin/plans");
    expect(plans.status).toBe(401);

    const overview = await ownerRequest("get", "/superadmin/overview");
    expect(overview.status).toBe(401);
  });

  it("lists business metadata without exposing POS data", async () => {
    const response = await adminRequest(
      "get",
      `/businesses?search=${encodeURIComponent("sales-test-")}`,
    );

    expect(response.status).toBe(200);
    const item = response.body.data.items.find(
      (business: any) => business.id === owner.businessId,
    );
    expect(item).toBeTruthy();
    expect(item).toMatchObject({
      id: owner.businessId,
      name: owner.business.name,
    });
    expect(item.owner).toMatchObject({
      email: owner.user.email,
    });
    expect(item).not.toHaveProperty("sales");
    expect(item).not.toHaveProperty("revenue");
    expect(item).not.toHaveProperty("products");
    expect(item).not.toHaveProperty("customers");
  });

  it("returns the subscription module catalog", async () => {
    const response = await adminRequest("get", "/module-catalog");

    expect(response.status).toBe(200);
    expect(response.body.data.map((module: any) => module.key)).toEqual([
      "dashboard",
      "products",
      "categories",
      "inventory",
      "sales",
      "purchases",
      "customers",
      "reports",
    ]);
  });

  it("validates plan modules and creates a dynamic plan", async () => {
    const invalid = await adminRequest("post", "/plans", {
      name: "Broken Plan",
      price: 10,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["not-a-module"],
      staffLimit: 2,
      isActive: true,
    });
    expect(invalid.status).toBe(422);

    const response = await adminRequest("post", "/plans", {
      name: "Starter POS",
      description: "Dashboard and sales with one staff seat.",
      price: 10,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["dashboard", "sales"],
      staffLimit: 1,
      isActive: true,
    });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      name: "Starter POS",
      price: 10,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["dashboard", "sales"],
      staffLimit: 1,
      isActive: true,
      subscriberCount: 0,
    });
    planId = response.body.data.id;

    const duplicate = await adminRequest("post", "/plans", {
      name: "Starter POS",
      price: 20,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["sales"],
      staffLimit: 1,
      isActive: true,
    });
    expect(duplicate.status).toBe(409);
  });

  it("lists and updates plans", async () => {
    const listed = await adminRequest("get", "/plans?search=starter");
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].id).toBe(planId);

    const updated = await adminRequest("patch", `/plans/${planId}`, {
      description: "Updated description for the Starter POS plan.",
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.description).toBe(
      "Updated description for the Starter POS plan.",
    );
  });

  it("assigns a plan to a business", async () => {
    const pastDate = "2020-01-01";
    const invalidEndDate = await adminRequest(
      "put",
      `/businesses/${owner.businessId}/subscription`,
      {
        planId,
        status: "active",
        endsAt: pastDate,
      },
    );
    expect(invalidEndDate.status).toBe(400);

    const assigned = await adminRequest(
      "put",
      `/businesses/${owner.businessId}/subscription`,
      {
        planId,
        status: "active",
        endsAt: futureDate,
        notes: "Integration test subscription",
      },
    );

    expect(assigned.status).toBe(200);
    expect(assigned.body.data.subscription).toMatchObject({
      status: "active",
      planId,
      planName: "Starter POS",
      price: 10,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["dashboard", "sales"],
      staffLimit: 1,
      staffCount: 0,
    });
    expect(assigned.body.data.subscription.notes).toBe(
      "Integration test subscription",
    );
  });

  it("restricts owner module permissions to the subscribed plan", async () => {
    const me = await ownerRequest("get", "/auth/me");

    expect(me.status).toBe(200);
    expect(me.body.data.permissions).toContain("dashboard.view");
    expect(me.body.data.permissions).toContain("sales.view");
    expect(me.body.data.permissions).not.toContain("products.view");
    expect(me.body.data.permissions).not.toContain("reports.view");
    expect(me.body.data.permissions).not.toContain("inventory.view");
    expect(me.body.data.subscription.status).toBe("active");
    expect(me.body.data.subscription.planName).toBe("Starter POS");
    expect(me.body.data.subscription).not.toHaveProperty("notes");

    const dashboard = await ownerRequest("get", "/dashboard/overview");
    expect(dashboard.status).toBe(200);

    const reports = await ownerRequest("get", "/reports");
    expect(reports.status).toBe(403);

    const inventory = await ownerRequest("get", "/inventory");
    expect(inventory.status).toBe(403);

    const staffSettings = await ownerRequest("get", "/staff");
    expect(staffSettings.status).toBe(200);
  });

  it("limits staff accounts according to the current plan", async () => {
    const first = await ownerRequest("post", "/staff", {
      firstName: "Plan",
      lastName: "Seller",
      email: "plan-seller@example.com",
      password: "PlanStaffPassword123!",
      roleId: staffRole._id.toString(),
    });

    expect(first.status).toBe(201);
    firstStaffId = first.body.data.id;

    const second = await ownerRequest("post", "/staff", {
      firstName: "Second",
      lastName: "Seller",
      email: "plan-seller-2@example.com",
      password: "PlanStaffPassword123!",
      roleId: staffRole._id.toString(),
    });

    expect(second.status).toBe(403);
    expect(second.body.message).toContain("staff");
    expect(firstStaffId).toBeTruthy();
  });

  it("returns an overview with subscription metrics", async () => {
    const response = await adminRequest("get", "/overview");
    expect(response.status).toBe(200);

    const data = response.body.data;
    expect(data.totals.businesses).toBeGreaterThanOrEqual(1);
    expect(data.totals.plans).toBeGreaterThanOrEqual(1);
    expect(data.totals.activeSubscriptions).toBeGreaterThanOrEqual(1);
    expect(data.subscriptionStatus.active).toBeGreaterThanOrEqual(1);
    expect(data.mrr.USD).toBeGreaterThanOrEqual(10);

    const breakdown = data.planBreakdown.find(
      (plan: any) => plan.planId === planId,
    );
    expect(breakdown).toMatchObject({
      planName: "Starter POS",
      activeSubscribers: 1,
    });

    // Integration files share a database and run concurrently, so the five
    // most recent businesses can vary. Assert the response shape and privacy
    // boundary instead of relying on fixture ordering.
    expect(Array.isArray(data.recentBusinesses)).toBe(true);
    expect(data.recentBusinesses.length).toBeGreaterThan(0);
    expect(data.recentBusinesses.length).toBeLessThanOrEqual(5);

    for (const business of data.recentBusinesses) {
      expect(business).not.toHaveProperty("sales");
      expect(business).not.toHaveProperty("customers");
      expect(business).not.toHaveProperty("payments");
    }
  });

  it("blocks access when the subscription expires or becomes inactive", async () => {
    await BusinessSubscription.updateOne(
      { businessId: owner.businessId },
      {
        $set: {
          endsAt: new Date(Date.now() - 60_000),
          status: "active",
        },
      },
    );

    const expiredMe = await ownerRequest("get", "/auth/me");
    expect(expiredMe.status).toBe(200);
    expect(expiredMe.body.data.permissions).toEqual([]);
    expect(expiredMe.body.data.subscription.status).toBe("expired");

    const expiredSales = await ownerRequest("get", "/sales");
    expect(expiredSales.status).toBe(403);

    await BusinessSubscription.updateOne(
      { businessId: owner.businessId },
      {
        $set: {
          endsAt: new Date(Date.now() + 30 * 86_400_000),
          status: "inactive",
        },
      },
    );

    const inactiveMe = await ownerRequest("get", "/auth/me");
    expect(inactiveMe.status).toBe(200);
    expect(inactiveMe.body.data.permissions).toEqual([]);
    expect(inactiveMe.body.data.subscription.status).toBe("inactive");

    const inactiveSales = await ownerRequest("get", "/sales");
    expect(inactiveSales.status).toBe(403);

    await BusinessSubscription.updateOne(
      { businessId: owner.businessId },
      { $set: { endsAt: null, status: "active" } },
    );

    const restored = await ownerRequest("get", "/sales");
    expect(restored.status).toBe(200);
  });
});
