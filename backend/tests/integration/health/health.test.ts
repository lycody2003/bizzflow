import { describe, expect, it, vi } from "vitest";
import request from "supertest";

import app from "../../../src/app";
import configEnv from "../../../src/configs/env";
import database from "../../../src/configs/database";

describe("Health Integration", () => {
  const endpoint = `${configEnv.API_BASE_PATH}/health`;

  it("returns the application health status", async () => {
    vi.spyOn(database, "getStatus").mockReturnValue("connected");

    const response = await request(app).get(endpoint);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-security-policy"]).toBeTruthy();

    expect(response.body.message).toBe("Application is healthy");

    expect(response.body.data).toMatchObject({
      application: configEnv.APP_NAME,
      version: configEnv.APP_VERSION,
      status: "ok",
      database: "connected",
      environment: configEnv.NODE_ENV,
    });

    expect(typeof response.body.data.uptime).toBe("number");
    expect(response.body.data.uptime).toBeGreaterThanOrEqual(0);

    expect(Number.isNaN(Date.parse(response.body.data.timestamp))).toBe(false);
  });

  it("returns 503 when the database is disconnected", async () => {
    vi.spyOn(database, "getStatus").mockReturnValue("disconnected");

    const response = await request(app).get(endpoint);

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
  });

  it.each(["connecting", "disconnecting"])(
    "returns 503 when the database is %s",
    async (databaseStatus) => {
      vi.spyOn(database, "getStatus").mockReturnValue(databaseStatus);

      const response = await request(app).get(endpoint);

      expect(response.status).toBe(503);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe("Application is not ready");
      expect(response.body.errors.database).toBe(databaseStatus);
    },
  );
});
