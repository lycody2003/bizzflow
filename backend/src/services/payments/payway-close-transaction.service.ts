import { createHmac } from "node:crypto";

import configEnv from "../../configs/env";
import AppError from "../../shared/errors/app.error";
import payWayCredentialService from "./payway-credential.service";

export interface PayWayCloseTransactionInput {
  businessId: string;
  environment: "sandbox" | "production";
  merchantTransactionId: string;
}

type PayWayFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

/**
 * Cancels a pending PayWay checkout so it can no longer be paid.
 * PayWay treats closing an already-cancelled transaction as a success.
 */
export class PayWayCloseTransactionService {
  constructor(
    private readonly credentialService = payWayCredentialService,
    private readonly fetchClient: PayWayFetch = fetch,
    private readonly timeoutMs = 30_000,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async closeTransaction(input: PayWayCloseTransactionInput): Promise<void> {
    const { businessId, environment, merchantTransactionId } = input;

    if (!businessId?.trim()) {
      throw new AppError("Business ID is required.", 400);
    }

    if (
      !merchantTransactionId?.trim() ||
      merchantTransactionId.length > 20
    ) {
      throw new AppError("A valid merchant transaction ID is required.", 400);
    }

    let credentials;
    let endpoint: string;

    try {
      credentials = await this.credentialService.getCredentials({
        businessId,
        environment,
      });

      endpoint = configEnv.getPayWayUrls(environment).closeTransaction;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }

      throw new AppError(
        "Unable to prepare PayWay transaction cancellation.",
        503,
      );
    }

    const reqTime = this.now()
      .toISOString()
      .replace(/[-:TZ.]/g, "")
      .slice(0, 14);

    const hash = createHmac("sha512", credentials.apiKey)
      .update(
        reqTime + credentials.merchantId + merchantTransactionId,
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
          merchant_id: credentials.merchantId,
          tran_id: merchantTransactionId,
          hash,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new AppError(
        "Unable to reach PayWay to cancel the payment. Please try again.",
        502,
      );
    }

    if (!response.ok) {
      throw new AppError(
        `PayWay could not cancel the transaction (HTTP ${response.status}).`,
        502,
      );
    }

    let result: unknown;

    try {
      result = await response.json();
    } catch {
      throw new AppError(
        "PayWay returned an invalid cancellation response.",
        502,
      );
    }

    if (
      typeof result !== "object" ||
      result === null ||
      Array.isArray(result)
    ) {
      throw new AppError(
        "PayWay returned an unexpected cancellation response.",
        502,
      );
    }

    const status = (result as Record<string, unknown>).status;

    if (
      typeof status !== "object" ||
      status === null ||
      Array.isArray(status)
    ) {
      throw new AppError(
        "PayWay returned an incomplete cancellation response.",
        502,
      );
    }

    const statusRecord = status as Record<string, unknown>;

    if (
      (statusRecord.code !== "00" && statusRecord.code !== 0) ||
      statusRecord.tran_id !== merchantTransactionId
    ) {
      throw new AppError(
        "PayWay could not cancel the transaction. It may already be paid — check the payment status before retrying.",
        409,
      );
    }
  }
}

export default new PayWayCloseTransactionService();
