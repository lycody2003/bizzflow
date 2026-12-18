import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { PayWayConnectionVerificationService } from
  "../../../../src/services/payments/payway-connection-verification.service";

const now = new Date("2026-01-01T01:02:03.000Z");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createService(fetchClient: ReturnType<typeof vi.fn>) {
  return new PayWayConnectionVerificationService(
    fetchClient as never,
    1000,
    () => now,
    () => "VERIFYPROBE01",
  );
}

describe("PayWayConnectionVerificationService", () => {
  const input = {
    environment: "sandbox" as const,
    merchantId: "merchant-001",
    apiKey: "sandbox-secret",
  };

  it("sends a signed check-transaction probe and accepts transaction-not-found", async () => {
    const fetchClient = vi.fn().mockResolvedValue(
      jsonResponse({
        status: {
          code: 6,
          message: "tran_id not found",
          tran_id: "VERIFYPROBE01",
        },
      }),
    );

    await expect(
      createService(fetchClient).verifyCredentials(input),
    ).resolves.toBeUndefined();

    expect(fetchClient).toHaveBeenCalledOnce();

    const [url, init] = fetchClient.mock.calls[0];
    expect(url).toBe(
      "https://checkout-sandbox.payway.com.kh/api/payment-gateway/v1/payments/check-transaction-2",
    );
    expect(init.method).toBe("POST");

    const expectedHash = createHmac("sha512", "sandbox-secret")
      .update("20260101010203merchant-001VERIFYPROBE01", "utf8")
      .digest("base64");

    expect(JSON.parse(init.body)).toEqual({
      req_time: "20260101010203",
      merchant_id: "merchant-001",
      tran_id: "VERIFYPROBE01",
      hash: expectedHash,
    });
  });

  it("accepts a successful transaction response as proof of valid credentials", async () => {
    const fetchClient = vi.fn().mockResolvedValue(
      jsonResponse({ status: { code: "00", message: "Success!" } }),
    );

    await expect(
      createService(fetchClient).verifyCredentials(input),
    ).resolves.toBeUndefined();
  });

  it("rejects credentials that PayWay rejects with HTTP 403", async () => {
    const fetchClient = vi.fn().mockResolvedValue(
      jsonResponse(
        { status: { code: 5, message: "wrong hash" } },
        403,
      ),
    );

    await expect(
      createService(fetchClient).verifyCredentials(input),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "PayWay rejected the Merchant ID or API Key.",
    });
  });

  it("rejects an unsuccessful business response", async () => {
    const fetchClient = vi.fn().mockResolvedValue(
      jsonResponse({ status: { code: 5, message: "wrong hash" } }),
    );

    await expect(
      createService(fetchClient).verifyCredentials(input),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("does not report success for an unexpected response", async () => {
    const fetchClient = vi.fn().mockResolvedValue(
      jsonResponse({ status: { code: 99, message: "Unexpected" } }),
    );

    await expect(
      createService(fetchClient).verifyCredentials(input),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reports provider availability failures as a bad gateway", async () => {
    const fetchClient = vi.fn().mockRejectedValue(
      new Error("network down"),
    );

    await expect(
      createService(fetchClient).verifyCredentials(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it("rejects an invalid JSON response", async () => {
    const fetchClient = vi.fn().mockResolvedValue(
      new Response("not-json", { status: 200 }),
    );

    await expect(
      createService(fetchClient).verifyCredentials(input),
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it("validates required credentials before contacting PayWay", async () => {
    const fetchClient = vi.fn();

    await expect(
      createService(fetchClient).verifyCredentials({
        ...input,
        merchantId: "  ",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(fetchClient).not.toHaveBeenCalled();
  });
});
