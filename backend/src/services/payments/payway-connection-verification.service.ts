import { createHmac, randomBytes } from "node:crypto";

import configEnv from "../../configs/env";
import AppError from "../../shared/errors/app.error";

export interface PayWayConnectionVerificationInput {
  environment: "sandbox" | "production";
  merchantId: string;
  apiKey: string;
}

type PayWayFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

/**
 * Checks that a Merchant ID and API Key are accepted by PayWay without
 * creating a payment.
 *
 * PayWay's check-transaction endpoint is used with a random, non-existent
 * transaction id. A valid credential set answers with "transaction not
 * found" (code 6); an invalid hash / credential set is rejected by PayWay.
 */
export class PayWayConnectionVerificationService {
  constructor(
    private readonly fetchClient: PayWayFetch = fetch,
    private readonly timeoutMs = 30_000,
    private readonly now: () => Date = () => new Date(),
    private readonly generateProbeTransactionId: () => string = () =>
      `VERIFY${randomBytes(6).toString("hex").toUpperCase()}`,
  ) {}

  async verifyCredentials(
    input: PayWayConnectionVerificationInput,
  ): Promise<void> {
    if (!configEnv.PAYWAY_ENABLED) {
      throw new AppError("PayWay payments are currently disabled.", 503);
    }

    const merchantId = input.merchantId?.trim();
    const apiKey = input.apiKey;

    if (!merchantId) {
      throw new AppError("PayWay Merchant ID is required.", 400);
    }

    if (!apiKey?.trim()) {
      throw new AppError("PayWay API Key is required.", 400);
    }

    let endpoint: string;

    try {
      endpoint = configEnv.getPayWayUrls(input.environment).checkTransaction;
    } catch {
      throw new AppError(
        "PayWay endpoint is not configured for this environment.",
        503,
      );
    }

    const reqTime = this.now()
      .toISOString()
      .replace(/[-:TZ.]/g, "")
      .slice(0, 14);

    const merchantTransactionId = this.generateProbeTransactionId().slice(
      0,
      20,
    );

    if (!merchantTransactionId) {
      throw new AppError(
        "Unable to prepare PayWay credential verification.",
        500,
      );
    }

    const hash = createHmac("sha512", apiKey)
      .update(
        reqTime + merchantId + merchantTransactionId,
        "utf8",
      )
      .digest("base64");

    let response: Response;

    try {
      response = await this.fetchClient(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          req_time: reqTime,
          merchant_id: merchantId,
          tran_id: merchantTransactionId,
          hash,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new AppError(
        "Unable to reach PayWay to verify the credentials.",
        502,
      );
    }

    let body: unknown;

    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new AppError(
          "PayWay rejected the Merchant ID or API Key.",
          400,
        );
      }

      throw new AppError(
        `PayWay credential verification failed with HTTP status ${response.status}.`,
        502,
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      throw new AppError(
        "PayWay returned an unexpected verification response.",
        502,
      );
    }

    const status = (body as Record<string, unknown>).status;

    if (
      typeof status !== "object" ||
      status === null ||
      Array.isArray(status)
    ) {
      throw new AppError(
        "PayWay returned an incomplete verification response.",
        502,
      );
    }

    const code = (status as Record<string, unknown>).code;

    // "00" means the hash was accepted (the probe transaction existed,
    // which is extraordinarily unlikely). "6" is PayWay's expected
    // "transaction not found" response for our random probe id.
    if (code === "00" || code === 0 || code === 6 || code === "6") {
      return;
    }

    if (code === 5 || code === "5") {
      throw new AppError(
        "PayWay rejected the Merchant ID or API Key.",
        400,
      );
    }

    throw new AppError(
      "PayWay could not verify these credentials. Check the Merchant ID, API Key and environment.",
      400,
    );
  }
}

export default new PayWayConnectionVerificationService();
