import { createHmac } from "node:crypto";

import configEnv from "../../configs/env";
import AppError from "../../shared/errors/app.error";
import payWayCredentialService from "./payway-credential.service";

export interface PayWayTransactionVerificationInput {
  businessId: string;
  environment: "sandbox" | "production";
  merchantTransactionId: string;
}

export interface PayWayTransactionVerificationResponse {
  status: {
    code: string;
    message?: string;
    tran_id: string;
  };
  data: {
    payment_status_code: number;
    payment_status: string;
    total_amount: number;
    payment_amount: number;
    payment_currency: string;
    [key: string]: unknown;
  } | null;
}

type PayWayFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export class PayWayTransactionVerificationService {
  constructor(
    private readonly credentialService = payWayCredentialService,
    private readonly fetchClient: PayWayFetch = fetch,
    private readonly timeoutMs = 30_000,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async checkTransaction(
    input: PayWayTransactionVerificationInput,
  ): Promise<PayWayTransactionVerificationResponse> {
    const {
      businessId,
      environment,
      merchantTransactionId,
    } = input;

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

      endpoint =
        configEnv.getPayWayUrls(environment).checkTransaction;
    } catch {
      throw new AppError(
        "Unable to prepare PayWay transaction verification.",
        503,
      );
    }

    const reqTime = this.now()
      .toISOString()
      .replace(/[-:TZ.]/g, "")
      .slice(0, 14);

    const hashInput =
      reqTime + credentials.merchantId + merchantTransactionId;

    const hash = createHmac("sha512", credentials.apiKey)
      .update(hashInput, "utf8")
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
        "Unable to reach PayWay to verify the transaction.",
        502,
      );
    }

    if (!response.ok) {
      throw new AppError(
        `PayWay verification failed with HTTP status ${response.status}.`,
        502,
      );
    }

    let result: unknown;

    try {
      result = await response.json();
    } catch {
      throw new AppError(
        "PayWay returned invalid verification JSON.",
        502,
      );
    }

    if (
      typeof result !== "object" ||
      result === null ||
      Array.isArray(result)
    ) {
      throw new AppError(
        "PayWay returned an unexpected verification response.",
        502,
      );
    }

    const providerResponse = result as Record<string, unknown>;
    const status = providerResponse.status;
    const data = providerResponse.data;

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

    const providerStatus = status as Record<string, unknown>;

    // PayWay can briefly report "transaction not found" (code 6)
    // immediately after a purchase while its lookup is still
    // catching up. That is a pending payment, not a failed one.
    if (providerStatus.code === 6 || providerStatus.code === "6") {
      return {
        status: {
          code: "6",
          message:
            typeof providerStatus.message === "string"
              ? providerStatus.message
              : undefined,
          tran_id:
            typeof providerStatus.tran_id === "string"
              ? providerStatus.tran_id
              : merchantTransactionId,
        },
        data: null,
      };
    }

    if (providerStatus.code !== "00" && providerStatus.code !== 0) {
      throw new AppError(
        "PayWay could not verify the transaction.",
        502,
      );
    }

    if (providerStatus.tran_id !== merchantTransactionId) {
      throw new AppError(
        "PayWay returned a different transaction ID.",
        502,
      );
    }

    const responseStatus = {
      code: String(providerStatus.code),
      message:
        typeof providerStatus.message === "string"
          ? providerStatus.message
          : undefined,
      tran_id: providerStatus.tran_id as string,
    };

    // An empty body can also occur while the transaction is not yet
    // available. Treat it as pending rather than approval.
    if (
      typeof data !== "object" ||
      data === null ||
      Array.isArray(data)
    ) {
      return {
        status: responseStatus,
        data: null,
      };
    }

    const paymentData = data as Record<string, unknown>;

    if (
      typeof paymentData.payment_status_code !== "number" ||
      typeof paymentData.payment_status !== "string" ||
      typeof paymentData.total_amount !== "number" ||
      !Number.isFinite(paymentData.total_amount) ||
      typeof paymentData.payment_amount !== "number" ||
      !Number.isFinite(paymentData.payment_amount) ||
      typeof paymentData.payment_currency !== "string"
    ) {
      throw new AppError(
        "PayWay returned incomplete transaction status data.",
        502,
      );
    }

    return {
      status: responseStatus,
      data: paymentData as PayWayTransactionVerificationResponse["data"],
    };
  }
}

export default new PayWayTransactionVerificationService();
