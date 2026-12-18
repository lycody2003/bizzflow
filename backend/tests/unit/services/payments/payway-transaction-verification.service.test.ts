import { createHmac } from "node:crypto";
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("../../../../src/configs/env", () => ({
  default: {
    getPayWayUrls: vi.fn(() => ({
      checkTransaction:
        "https://checkout-sandbox.payway.com.kh/api/payment-gateway/v1/payments/check-transaction-2",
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
  PayWayTransactionVerificationService,
  type PayWayTransactionVerificationInput,
} from "../../../../src/services/payments/payway-transaction-verification.service";

type FetchClient = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

const credentials = {
  businessId: "business-123",
  environment: "sandbox" as const,
  merchantId: "merchant-123",
  apiKey: "test-api-key",
};

const input: PayWayTransactionVerificationInput = {
  businessId: "business-123",
  environment: "sandbox",
  merchantTransactionId: "ORDER123",
};

const fixedDate = new Date("2026-12-14T12:30:45.000Z");

const successfulResponse = () =>
  new Response(
    JSON.stringify({
      status: {
        code: "00",
        message: "Success!",
        tran_id: "ORDER123",
      },
      data: {
        payment_status_code: 0,
        total_amount: 12.5,
        original_amount: 12.5,
        refund_amount: 0,
        discount_amount: 0,
        payment_amount: 12.5,
        payment_currency: "USD",
        apv: "753786",
        payment_status: "APPROVED",
        transaction_date: "2026-12-14 19:30:45",
      },
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );

describe("PayWayTransactionVerificationService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  const createService = (fetchClient?: FetchClient) => {
    vi.mocked(payWayCredentialService.getCredentials)
      .mockResolvedValue(credentials);

    return new PayWayTransactionVerificationService(
      payWayCredentialService,
      fetchClient ?? (async () => successfulResponse()),
      30_000,
      () => fixedDate,
    );
  };

  it("sends a correctly signed JSON check-transaction request", async () => {
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;

    const fetchClient: FetchClient = async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return successfulResponse();
    };

    const service = createService(fetchClient);
    const result = await service.checkTransaction(input);

    expect(capturedUrl).toContain("/payments/check-transaction-2");
    expect(capturedInit?.method).toBe("POST");
    expect(capturedInit?.headers).toMatchObject({
      "Content-Type": "application/json",
      Accept: "application/json",
    });

    const body = JSON.parse(String(capturedInit?.body));

    const expectedHash = createHmac("sha512", credentials.apiKey)
      .update(
        "20261214123045" +
        credentials.merchantId +
        input.merchantTransactionId,
        "utf8",
      )
      .digest("base64");

    expect(body).toEqual({
      req_time: "20261214123045",
      merchant_id: credentials.merchantId,
      tran_id: input.merchantTransactionId,
      hash: expectedHash,
    });

    expect(result.status.code).toBe("00");
    expect(result.data!.payment_status).toBe("APPROVED");
    expect(result.data!.payment_status_code).toBe(0);

    expect(payWayCredentialService.getCredentials).toHaveBeenCalledWith({
      businessId: input.businessId,
      environment: input.environment,
    });
  });

  it("treats a just-created transaction that is not found yet as pending", async () => {
    const service = createService(async () =>
      new Response(
        JSON.stringify({
          status: {
            code: 6,
            message: "tran_id not found",
            tran_id: input.merchantTransactionId,
          },
        }),
        { status: 200 },
      ),
    );

    const result = await service.checkTransaction(input);

    expect(result.status.code).toBe("6");
    expect(result.data).toBeNull();
  });

  it("treats a successful response without transaction data as pending", async () => {
    const service = createService(async () =>
      new Response(
        JSON.stringify({
          status: { code: "00", tran_id: input.merchantTransactionId },
        }),
        { status: 200 },
      ),
    );

    const result = await service.checkTransaction(input);

    expect(result.status.code).toBe("00");
    expect(result.data).toBeNull();
  });

  it("rejects a missing business ID before calling PayWay", async () => {
    const service = createService();

    await expect(
      service.checkTransaction({
        ...input,
        businessId: "",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(payWayCredentialService.getCredentials).not.toHaveBeenCalled();
  });

  it("rejects an invalid merchant transaction ID", async () => {
    const service = createService();

    await expect(
      service.checkTransaction({
        ...input,
        merchantTransactionId: "",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects a non-successful HTTP response", async () => {
    const service = createService(async () =>
      new Response("Provider error", { status: 500 }),
    );

    await expect(
      service.checkTransaction(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it("handles network errors without retrying", async () => {
    const fetchClient = vi.fn<FetchClient>()
      .mockRejectedValue(new Error("Network timeout"));

    const service = createService(fetchClient);

    await expect(
      service.checkTransaction(input),
    ).rejects.toMatchObject({ statusCode: 502 });

    expect(fetchClient).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid JSON", async () => {
    const service = createService(async () =>
      new Response("not-json", { status: 200 }),
    );

    await expect(
      service.checkTransaction(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it("rejects a provider transaction ID mismatch", async () => {
    const service = createService(async () =>
      new Response(
        JSON.stringify({
          status: { code: "00", tran_id: "OTHER-ORDER" },
          data: {
            payment_status_code: 0,
            payment_status: "APPROVED",
            total_amount: 12.5,
            payment_amount: 12.5,
            payment_currency: "USD",
          },
        }),
        { status: 200 },
      ),
    );

    await expect(
      service.checkTransaction(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it("rejects an unsuccessful provider response", async () => {
    const service = createService(async () =>
      new Response(
        JSON.stringify({
          status: { code: "01", message: "Not found" },
        }),
        { status: 200 },
      ),
    );

    await expect(
      service.checkTransaction(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it("rejects incomplete transaction status data", async () => {
    const service = createService(async () =>
      new Response(
        JSON.stringify({
          status: { code: "00", tran_id: "ORDER123" },
          data: {
            payment_status_code: 0,
            payment_status: "APPROVED",
          },
        }),
        { status: 200 },
      ),
    );

    await expect(
      service.checkTransaction(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });
});
