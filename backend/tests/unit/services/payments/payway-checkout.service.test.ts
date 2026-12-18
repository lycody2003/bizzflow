import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../src/configs/env", () => ({
  default: {
    PAYWAY_ENABLED: true,
    getPayWayUrls: vi.fn(() => ({
      purchase: "https://checkout-sandbox.payway.com.kh/api/payment-gateway/v1/payments/purchase",
    })),
  },
}));

vi.mock(
  "../../../../src/services/payments/payway-credential.service",
  () => ({
    default: {
      getCredentials: vi.fn(),
    },
  }),
);

import configEnv from "../../../../src/configs/env";
import payWayCredentialService from "../../../../src/services/payments/payway-credential.service";
import {
  PayWayCheckoutService,
  PayWayPreflightError,
  type PayWayFetch,
} from "../../../../src/services/payments/payway-checkout.service";

const credentials = {
  businessId: "business-123",
  environment: "sandbox" as const,
  merchantId: "merchant-business-123",
  apiKey: "test-business-api-key",
};

const input = {
  businessId: "business-123",
  environment: "sandbox" as const,
  purchase: {
    req_time: "20261211120000",
    tran_id: "ORDER123",
    amount: "10.00",
    currency: "USD",
    payment_option: "abapay_khqr_deeplink",
  },
};

const successfulResponse = () =>
  new Response(
    JSON.stringify({
      status: { code: "00", message: "Success" },
      qrString: "TEST_QR_STRING",
      transaction_id: "PROVIDER123",
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );

describe("PayWayCheckoutService", () => {
  afterEach(() => {
    vi.clearAllMocks();
    configEnv.PAYWAY_ENABLED = true;

    vi.mocked(configEnv.getPayWayUrls).mockReturnValue({
      baseUrl: "https://checkout-sandbox.payway.com.kh",
      purchase:
        "https://checkout-sandbox.payway.com.kh/api/payment-gateway/v1/payments/purchase",
      transactionDetail: "",
      closeTransaction: "",
      checkTransaction: "",
      refund: "",
      transactionList: "",
      exchangeRate: "",
    });
  });

  const createService = (fetchClient?: PayWayFetch) => {
    vi.mocked(payWayCredentialService.getCredentials).mockResolvedValue(
      credentials,
    );

    const mockedFetch: PayWayFetch =
      fetchClient ??
      (async () => successfulResponse());

    return new PayWayCheckoutService(
      payWayCredentialService,
      undefined,
      mockedFetch,
    );
  };

  it("creates a checkout using business-specific credentials", async () => {
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;

    const fetchClient: PayWayFetch = async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return successfulResponse();
    };

    const service = createService(fetchClient);
    const result = await service.createCheckout(input);

    expect(result).toHaveProperty("qrString", "TEST_QR_STRING");
    expect(capturedUrl).toContain("/payments/purchase");
    expect(capturedInit?.method).toBe("POST");
    expect(capturedInit?.body).toBeInstanceOf(FormData);

    const formData = capturedInit?.body as FormData;

    expect(formData.get("merchant_id")).toBe(credentials.merchantId);
    expect(formData.get("tran_id")).toBe("ORDER123");
    expect(formData.get("amount")).toBe("10.00");
    expect(formData.get("hash")).toBeTruthy();

    expect(payWayCredentialService.getCredentials).toHaveBeenCalledWith({
      businessId: input.businessId,
      environment: input.environment,
    });
  });

  it("rejects checkout when the global PayWay kill switch is disabled", async () => {
    configEnv.PAYWAY_ENABLED = false;

    const service = createService();

    await expect(service.createCheckout(input)).rejects.toMatchObject({
      name: "PayWayPreflightError",
      originalError: { statusCode: 503 },
    });

    expect(payWayCredentialService.getCredentials).not.toHaveBeenCalled();
  });

  it("classifies credential lookup failures as preflight failures", async () => {
    const credentialError = new Error("Credential lookup failed");

    const service = createService();

    vi.mocked(payWayCredentialService.getCredentials).mockRejectedValue(
      credentialError,
    );

    const promise = service.createCheckout(input);

    await expect(promise).rejects.toBeInstanceOf(PayWayPreflightError);
    await expect(promise).rejects.toMatchObject({
      originalError: credentialError,
    });
  });

  it("uses the Production URL for Production credentials", async () => {
    const productionInput = {
      ...input,
      environment: "production" as const,
    };

    vi.mocked(payWayCredentialService.getCredentials).mockResolvedValue({
      ...credentials,
      environment: "production",
    });

    vi.mocked(configEnv.getPayWayUrls).mockReturnValue({
      baseUrl: "https://production.example.com",
      purchase: "https://production.example.com/purchase",
      transactionDetail: "",
      closeTransaction: "",
      checkTransaction: "",
      refund: "",
      transactionList: "",
      exchangeRate: "",
    });

    let requestedUrl = "";

    const fetchClient: PayWayFetch = async (url) => {
      requestedUrl = String(url);
      return successfulResponse();
    };

    const service = new PayWayCheckoutService(
      payWayCredentialService,
      undefined,
      fetchClient,
    );

    await service.createCheckout(productionInput);

    expect(requestedUrl).toBe(
      "https://production.example.com/purchase",
    );

    expect(payWayCredentialService.getCredentials).toHaveBeenCalledWith({
      businessId: input.businessId,
      environment: "production",
    });
  });

  it("rejects checkout when the endpoint is not configured", async () => {
    vi.mocked(configEnv.getPayWayUrls).mockImplementation(() => {
      throw new Error("Production URL missing");
    });

    const service = createService();

    await expect(service.createCheckout(input)).rejects.toMatchObject({
      name: "PayWayPreflightError",
      originalError: { statusCode: 503 },
    });
  });

  it("rejects a non-successful PayWay HTTP response", async () => {
    const fetchClient: PayWayFetch = async () =>
      new Response("Provider error", { status: 500 });

    const service = createService(fetchClient);

    await expect(service.createCheckout(input)).rejects.toMatchObject({
      statusCode: 502,
    });
  });

  it("handles network errors without retrying the purchase request", async () => {
    const fetchClient = vi.fn<PayWayFetch>().mockRejectedValue(
      new Error("Network timeout"),
    );

    const service = createService(fetchClient);

    await expect(service.createCheckout(input)).rejects.toMatchObject({
      statusCode: 502,
    });

    expect(fetchClient).toHaveBeenCalledTimes(1);
  });

  it("rejects an unsuccessful PayWay business response with HTTP 200", async () => {
    const fetchClient: PayWayFetch = async () =>
      new Response(
        JSON.stringify({
          status: { code: "01", message: "Rejected" },
        }),
        { status: 200 },
      );

    const service = createService(fetchClient);

    await expect(service.createCheckout(input)).rejects.toMatchObject({
      statusCode: 502,
    });
  });

  it("rejects invalid JSON returned by PayWay", async () => {
    const fetchClient: PayWayFetch = async () =>
      new Response("not-json", { status: 200 });

    const service = createService(fetchClient);

    await expect(service.createCheckout(input)).rejects.toMatchObject({
      statusCode: 502,
    });
  });

  it("rejects an unexpected PayWay response format", async () => {
    const fetchClient: PayWayFetch = async () =>
      new Response(JSON.stringify(["unexpected"]), { status: 200 });

    const service = createService(fetchClient);

    await expect(service.createCheckout(input)).rejects.toMatchObject({
      statusCode: 502,
    });
  });

  it("rejects an empty business ID", async () => {
    const service = createService();

    await expect(
      service.createCheckout({
        ...input,
        businessId: " ",
      }),
    ).rejects.toMatchObject({
      name: "PayWayPreflightError",
      originalError: { statusCode: 400 },
    });

    expect(payWayCredentialService.getCredentials).not.toHaveBeenCalled();
  });
});
