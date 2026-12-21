import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import app from "../../../src/app";
import configEnv from "../../../src/configs/env";
import RefreshToken from "../../../src/models/refresh-token.model";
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
const originalPassword = "OriginalPassword123!";
const newPassword = "ReplacementPassword456!";

describe("Password change session revocation", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures();

    owner.user.passwordHash = await passwordService.hashPassword(originalPassword);
    owner.user.tokenVersion = 0;
    await owner.user.save();
  });

  afterAll(async () => {
    if (owner) {
      await RefreshToken.deleteMany({ userId: owner.userId });
      await cleanupSalesFixtures(owner.businessId, owner.userId);
    }

    await disconnectTestDatabase();
  });

  it("revokes access and refresh tokens after a self-service password change", async () => {
    const agent = request.agent(app);
    const csrfResponse = await agent.get(`${api}/csrf/token`);
    const csrfToken = csrfResponse.body.data.csrfToken as string;

    const loginResponse = await agent
      .post(`${api}/auth/login`)
      .set("x-csrf-token", csrfToken)
      .send({
        email: owner.user.email,
        password: originalPassword,
      });

    expect(loginResponse.status).toBe(200);
    const oldAccessToken = loginResponse.body.data.accessToken as string;

    const changeResponse = await agent
      .patch(`${api}/users/me/password`)
      .set("Authorization", `Bearer ${oldAccessToken}`)
      .set("x-csrf-token", csrfToken)
      .send({
        currentPassword: originalPassword,
        newPassword,
      });

    expect(changeResponse.status).toBe(200);

    const oldAccessResponse = await request(app)
      .get(`${api}/auth/me`)
      .set("Authorization", `Bearer ${oldAccessToken}`);

    expect(oldAccessResponse.status).toBe(401);

    const oldRefreshResponse = await agent
      .post(`${api}/auth/refresh`)
      .set("x-csrf-token", csrfToken);

    expect(oldRefreshResponse.status).toBe(401);

    const oldPasswordLogin = await agent
      .post(`${api}/auth/login`)
      .set("x-csrf-token", csrfToken)
      .send({
        email: owner.user.email,
        password: originalPassword,
      });

    expect(oldPasswordLogin.status).toBe(401);

    const newPasswordLogin = await agent
      .post(`${api}/auth/login`)
      .set("x-csrf-token", csrfToken)
      .send({
        email: owner.user.email,
        password: newPassword,
      });

    expect(newPasswordLogin.status).toBe(200);
    expect(newPasswordLogin.body.data.user).not.toHaveProperty("passwordHash");
    expect(newPasswordLogin.body.data.user).not.toHaveProperty("tokenVersion");

    const storedUser = await mongoose.model("User").findById(owner.userId).select("+passwordHash");
    expect(storedUser?.tokenVersion).toBeGreaterThan(0);
  });
});
