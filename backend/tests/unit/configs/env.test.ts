import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const setupEnvironment = () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("MONGODB_URI", "mongodb://localhost:27017/bizzflow_test");
  vi.stubEnv(
    "JWT_ACCESS_SECRET",
    "test-jwt-secret-0123456789-abcdefghijklmnopqrstuvwxyz",
  );
  vi.stubEnv(
    "CSRF_SECRET",
    "test-csrf-secret-9876543210-zyxwvutsrqponmlkjihgfedcba",
  );
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-api-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-api-secret");
  vi.stubEnv("SMTP_HOST", "smtp.example.com");
  vi.stubEnv("SMTP_PORT", "587");
  vi.stubEnv("SMTP_USER", "test@example.com");
  vi.stubEnv("SMTP_PASS", "test-smtp-password");
};

const loadConfig = async () => {
  vi.resetModules();
  return (await import("../../../src/configs/env")).default;
};

beforeEach(() => {
  vi.spyOn(process, "exit").mockImplementation(((code?: number): never => {
    throw new Error(`EXIT ${code ?? 0}`);
  }) as never);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("PayWay environment URL configuration", () => {
  it("resolves Sandbox endpoints using the Sandbox base URL", async () => {
    setupEnvironment();
    vi.stubEnv(
      "PAYWAY_SANDBOX_BASE_URL",
      "https://sandbox.example.com",
    );

    const config = await loadConfig();
    const urls = config.getPayWayUrls("sandbox");

    expect(urls.baseUrl).toBe("https://sandbox.example.com");
    expect(urls.purchase).toBe(
      "https://sandbox.example.com/api/payment-gateway/v1/payments/purchase",
    );
    expect(urls.transactionDetail).toBe(
      "https://sandbox.example.com/api/payment-gateway/v1/payments/transaction-detail",
    );
  });

  it("throws when the Production base URL is not configured", async () => {
    setupEnvironment();
    vi.stubEnv("PAYWAY_PRODUCTION_BASE_URL", undefined);

    const config = await loadConfig();

    expect(() => config.getPayWayUrls("production")).toThrow(
      "PayWay production base URL is not configured",
    );
  });

  it("resolves Production endpoints using the configured Production base URL", async () => {
    setupEnvironment();
    vi.stubEnv(
      "PAYWAY_PRODUCTION_BASE_URL",
      "https://production.example.com",
    );

    const config = await loadConfig();
    const urls = config.getPayWayUrls("production");

    expect(urls.baseUrl).toBe("https://production.example.com");
    expect(urls.purchase).toBe(
      "https://production.example.com/api/payment-gateway/v1/payments/purchase",
    );
    expect(urls.refund).toBe(
      "https://production.example.com/api/merchant-portal/merchant-access/online-transaction/refund",
    );
  });

  it("resolves endpoints correctly when the base URL has a trailing slash", async () => {
    setupEnvironment();
    vi.stubEnv(
      "PAYWAY_SANDBOX_BASE_URL",
      "https://sandbox.example.com/",
    );

    const config = await loadConfig();
    const urls = config.getPayWayUrls("sandbox");

    expect(urls.purchase).toBe(
      "https://sandbox.example.com/api/payment-gateway/v1/payments/purchase",
    );
  });

});

describe("Security-sensitive environment validation", () => {
  it("rejects the documented JWT placeholder secret", async () => {
    setupEnvironment();
    vi.stubEnv(
      "JWT_ACCESS_SECRET",
      "replace_with_a_random_secret_at_least_32_characters",
    );

    await expect(loadConfig()).rejects.toThrow("EXIT");
  });

  it("rejects an all-same-character JWT secret", async () => {
    setupEnvironment();
    vi.stubEnv("JWT_ACCESS_SECRET", "a".repeat(64));

    await expect(loadConfig()).rejects.toThrow("EXIT");
  });

  it("rejects a wildcard CORS origin", async () => {
    setupEnvironment();
    vi.stubEnv("CORS_ORIGIN", "*");

    await expect(loadConfig()).rejects.toThrow("EXIT");
  });

  it("requires HTTPS frontend and CORS origins in production", async () => {
    setupEnvironment();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "JWT_ACCESS_SECRET",
      "production-jwt-secret-0123456789-abcdefghijklmnopqrstuvwxyz",
    );
    vi.stubEnv(
      "CSRF_SECRET",
      "production-csrf-secret-9876543210-zyxwvutsrqponmlkjihgfedcba",
    );

    await expect(loadConfig()).rejects.toThrow("EXIT");
  });
});
