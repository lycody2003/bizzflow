import { afterEach, describe, expect, it, vi } from "vitest";

const setupEnvironment = () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("MONGODB_URI", "mongodb://localhost:27017/bizzflow_test");
  vi.stubEnv("JWT_ACCESS_SECRET", "a".repeat(32));
  vi.stubEnv("CSRF_SECRET", "b".repeat(32));
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "test-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test-api-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test-api-secret");
};

const loadConfig = async () => {
  vi.resetModules();
  return (await import("../../../src/configs/env")).default;
};

afterEach(() => {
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

  it("preserves the legacy PayWay URL getters", async () => {
    setupEnvironment();
    vi.stubEnv("PAYWAY_BASE_URL", "https://legacy.example.com");

    const config = await loadConfig();

    expect(config.PAYWAY_BASE_URL).toBe("https://legacy.example.com");
    expect(config.PAYWAY_PURCHASE_URL).toBe(
      "https://legacy.example.com/api/payment-gateway/v1/payments/purchase",
    );
  });
});
