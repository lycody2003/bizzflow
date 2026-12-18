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
import User from "../../../src/models/user.model";
import RefreshToken from "../../../src/models/refresh-token.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const staffEndpoint = `${configEnv.API_BASE_PATH}/staff`;

describe("Staff accounts and permission enforcement", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let csrfToken = "";
  let salesRole: any;
  let managerRole: any;
  let inactiveRole: any;
  let staffId = "";
  let staffToken = "";
  const staffEmail = "staff-member@example.com";
  const staffPassword = "StaffPassword123!";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures();

    const csrfResponse = await request(app).get(
      `${configEnv.API_BASE_PATH}/csrf/token`,
    );
    csrfToken = csrfResponse.body.data.csrfToken;

    salesRole = await BusinessRole.create({
      businessId: owner.businessId,
      name: "Sales Viewer",
      nameKey: "sales viewer",
      permissions: ["sales.view"],
    });

    managerRole = await BusinessRole.create({
      businessId: owner.businessId,
      name: "Sales Manager",
      nameKey: "sales manager",
      permissions: [
        "sales.view",
        "sales.create",
        "sales.update",
        "reports.view",
      ],
    });

    inactiveRole = await BusinessRole.create({
      businessId: owner.businessId,
      name: "Retired Role",
      nameKey: "retired role",
      permissions: ["sales.view"],
      isActive: false,
    });
  });

  afterAll(async () => {
    try {
      if (owner) {
        const staffUsers = await User.find({
          businessId: owner.businessId,
          roleId: { $exists: true, $ne: null },
        })
          .select("_id")
          .lean();

        const staffIds = staffUsers.map((user: any) => user._id);

        await Promise.all([
          RefreshToken.deleteMany({ userId: { $in: staffIds } }),
          User.deleteMany({ _id: { $in: staffIds } }),
          BusinessRole.deleteMany({ businessId: owner.businessId }),
        ]);

        await cleanupSalesFixtures(owner.businessId, owner.userId);
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  function ownerRequest(
    method: "get" | "post" | "patch" | "delete",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const req = request(app)
      [method](`${staffEndpoint}${path}`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    if (method !== "get") {
      req
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? req.send(body) : req;
  }

  function login(email: string, password: string) {
    return request(app)
      .post(`${configEnv.API_BASE_PATH}/auth/login`)
      .set("Cookie", `csrfToken=${csrfToken}`)
      .set("x-csrf-token", csrfToken)
      .send({ email, password });
  }

  function staffRequest(
    method: "get" | "post" | "patch" | "delete",
    path: string,
    body?: Record<string, unknown>,
  ) {
    const req = request(app)
      [method](`${configEnv.API_BASE_PATH}${path}`)
      .set("Authorization", `Bearer ${staffToken}`);

    if (method !== "get") {
      req
        .set("Cookie", `csrfToken=${csrfToken}`)
        .set("x-csrf-token", csrfToken);
    }

    return body ? req.send(body) : req;
  }

  it("requires authentication for staff management", async () => {
    const response = await request(app).get(staffEndpoint);

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it("returns an empty staff list for a new business", async () => {
    const response = await ownerRequest("get", "");

    expect(response.status).toBe(200);
    expect(response.body.data.items).toEqual([]);
    expect(response.body.data.pagination.total).toBe(0);
  });

  it("rejects an invalid staff payload and an inactive role", async () => {
    const invalid = await ownerRequest("post", "", {
      firstName: "A",
      lastName: "B",
      email: "not-an-email",
      password: "short",
      roleId: salesRole._id.toString(),
    });
    expect(invalid.status).toBe(422);

    const inactive = await ownerRequest("post", "", {
      firstName: "Inactive",
      lastName: "Role",
      email: "inactive-role@example.com",
      password: staffPassword,
      roleId: inactiveRole._id.toString(),
    });
    expect(inactive.status).toBe(400);
  });

  it("creates a staff account with an active role", async () => {
    const response = await ownerRequest("post", "", {
      firstName: "Staff",
      lastName: "Member",
      email: staffEmail,
      password: staffPassword,
      roleId: salesRole._id.toString(),
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    const staff = response.body.data;
    staffId = staff.id;

    expect(staff).toMatchObject({
      firstName: "Staff",
      lastName: "Member",
      email: staffEmail,
      status: "active",
      roleId: salesRole._id.toString(),
    });
    expect(staff.role.name).toBe("Sales Viewer");
    expect(staff).not.toHaveProperty("passwordHash");
    expect(staff).not.toHaveProperty("password");
  });

  it("rejects a duplicate staff email", async () => {
    const response = await ownerRequest("post", "", {
      firstName: "Another",
      lastName: "Staff",
      email: staffEmail,
      password: staffPassword,
      roleId: salesRole._id.toString(),
    });

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
  });

  it("lists and filters staff accounts", async () => {
    const list = await ownerRequest("get", "?search=staff-member&status=active&limit=10");

    expect(list.status).toBe(200);
    expect(list.body.data.pagination.total).toBe(1);
    expect(list.body.data.items[0].id).toBe(staffId);

    const byRole = await ownerRequest(
      "get",
      `?roleId=${managerRole._id.toString()}`,
    );
    expect(byRole.body.data.items).toEqual([]);
  });

  it("lets a staff member sign in and returns role-based access on /auth/me", async () => {
    const loginResponse = await login(staffEmail, staffPassword);

    expect(loginResponse.status).toBe(200);
    staffToken = loginResponse.body.data.accessToken;
    expect(typeof staffToken).toBe("string");

    const me = await request(app)
      .get(`${configEnv.API_BASE_PATH}/auth/me`)
      .set("Authorization", `Bearer ${staffToken}`);

    expect(me.status).toBe(200);
    expect(me.body.data).toMatchObject({
      email: staffEmail,
      isOwner: false,
      permissions: ["sales.view"],
    });
    expect(me.body.data.role.name).toBe("Sales Viewer");
    expect(me.body.data.business.id).toBe(owner.businessId);
  });

  it("allows permitted modules and supporting catalog reads for staff", async () => {
    const sales = await staffRequest("get", "/sales");
    expect(sales.status).toBe(200);

    const products = await staffRequest("get", "/products");
    expect(products.status).toBe(200);

    // Customer lookup is supporting data for the permitted Sales module.
    const customers = await staffRequest("get", "/customers");
    expect(customers.status).toBe(200);

    const business = await staffRequest("get", "/businesses/me");
    expect(business.status).toBe(200);

    const paymentStatus = await staffRequest(
      "get",
      "/businesses/me/payment-config/status",
    );
    expect(paymentStatus.status).toBe(200);
  });

  it("denies modules the staff role does not grant", async () => {
    const dashboard = await staffRequest("get", "/dashboard/overview");
    expect(dashboard.status).toBe(403);
    expect(dashboard.body.success).toBe(false);

    const reports = await staffRequest("get", "/reports?currency=USD");
    expect(reports.status).toBe(403);

    const inventory = await staffRequest("get", "/inventory");
    expect(inventory.status).toBe(403);

    const purchases = await staffRequest("get", "/purchases");
    expect(purchases.status).toBe(403);

    const units = await staffRequest("get", "/units");
    expect(units.status).toBe(403);
  });

  it("does not let a sales.view-only role create or mutate sales", async () => {
    const createSale = await staffRequest("post", "/sales", {
      items: [],
      currency: "USD",
    });
    expect(createSale.status).toBe(403);

    const updateSale = await staffRequest(
      "patch",
      `/sales/${new mongoose.Types.ObjectId().toString()}`,
      { notes: "not allowed" },
    );
    expect(updateSale.status).toBe(403);

    const completeSale = await staffRequest(
      "post",
      `/sales/${new mongoose.Types.ObjectId().toString()}/complete`,
      { method: "cash" },
    );
    expect(completeSale.status).toBe(403);
  });

  it("blocks staff from all owner-only settings APIs", async () => {
    const roles = await staffRequest("get", "/roles?status=all");
    expect(roles.status).toBe(403);

    const permissions = await staffRequest("get", "/permissions");
    expect(permissions.status).toBe(403);

    const staffList = await staffRequest("get", "/staff");
    expect(staffList.status).toBe(403);

    const paymentConfig = await staffRequest(
      "get",
      "/businesses/me/payment-config?environment=sandbox",
    );
    expect(paymentConfig.status).toBe(403);

    const updateBusiness = await staffRequest("patch", "/businesses/me", {
      name: "Should not change",
    });
    expect(updateBusiness.status).toBe(403);

    const createStaff = await staffRequest("post", "/staff", {
      firstName: "Nope",
      lastName: "Nope",
      email: "nope@example.com",
      password: staffPassword,
      roleId: salesRole._id.toString(),
    });
    expect(createStaff.status).toBe(403);
  });

  it("updates staff details, role and password", async () => {
    const response = await ownerRequest("patch", `/${staffId}`, {
      firstName: "Updated",
      roleId: managerRole._id.toString(),
      password: "NewStaffPassword123!",
    });

    expect(response.status).toBe(200);
    expect(response.body.data.firstName).toBe("Updated");
    expect(response.body.data.role.name).toBe("Sales Manager");
    expect(response.body.data.role.permissions).toContain("reports.view");
  });

  it("uses the old password no longer and new password for login", async () => {
    const oldPassword = await login(staffEmail, staffPassword);
    expect(oldPassword.status).toBe(401);

    const newPassword = await login(staffEmail, "NewStaffPassword123!");
    expect(newPassword.status).toBe(200);

    staffToken = newPassword.body.data.accessToken;

    const reports = await staffRequest("get", "/reports?currency=USD");
    expect(reports.status).toBe(200);

    const dashboard = await staffRequest("get", "/dashboard/overview");
    expect(dashboard.status).toBe(403);
  });

  it("revokes staff access when deactivated and restores it when reactivated", async () => {
    const deactivate = await ownerRequest("delete", `/${staffId}`);
    expect(deactivate.status).toBe(200);
    expect(deactivate.body.data.status).toBe("inactive");

    const blocked = await staffRequest("get", "/auth/me");
    expect(blocked.status).toBe(401);

    const blockedLogin = await login(staffEmail, "NewStaffPassword123!");
    expect(blockedLogin.status).toBe(401);

    const activate = await ownerRequest("post", `/${staffId}/activate`, {});
    expect(activate.status).toBe(200);
    expect(activate.body.data.status).toBe("active");

    const restored = await staffRequest("get", "/auth/me");
    expect(restored.status).toBe(200);
  });

  it("returns the owner's full access profile from /auth/me", async () => {
    const response = await request(app)
      .get(`${configEnv.API_BASE_PATH}/auth/me`)
      .set("Authorization", `Bearer ${owner.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.isOwner).toBe(true);
    expect(response.body.data.role).toBeNull();
    expect(response.body.data.permissions).toContain("reports.view");
    expect(response.body.data.permissions).toContain("purchases.view");
    expect(response.body.data.permissions).toContain("sales.view");
  });
});
