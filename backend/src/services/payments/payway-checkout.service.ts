import configEnv from "../../configs/env";
import AppError from "../../shared/errors/app.error";
import payWayCredentialService from "./payway-credential.service";
import {
  PayWayPurchaseService,
  type PayWayPurchaseInput,
} from "./payway-purchase.service";

export interface PayWayCheckoutInput {
  businessId: string;
  environment: "sandbox" | "production";
  purchase: Omit<PayWayPurchaseInput, "merchant_id">;
}

export interface PayWayProviderResponse {
  [key: string]: unknown;
}

export type PayWayFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export class PayWayPreflightError extends Error {
  public readonly originalError: unknown;

  constructor(originalError: unknown) {
    const message =
      originalError instanceof Error
        ? originalError.message
        : "PayWay checkout preflight failed.";

    super(message);
    this.name = "PayWayPreflightError";
    this.originalError = originalError;
  }
}

export class PayWayCheckoutService {
  constructor(
    private readonly credentialService = payWayCredentialService,
    private readonly purchaseServiceFactory = (
      apiKey: string,
    ) => new PayWayPurchaseService(() => apiKey),
    private readonly fetchClient: PayWayFetch = fetch,
    private readonly timeoutMs = 30_000,
  ) {}

  async createCheckout(
    input: PayWayCheckoutInput,
  ): Promise<PayWayProviderResponse> {
    let purchaseUrl: string;
    let formData: FormData;

    try {
      if (!configEnv.PAYWAY_ENABLED) {
        throw new AppError("PayWay payments are currently disabled.", 503);
      }

      if (!input.businessId?.trim()) {
        throw new AppError("Business ID is required.", 400);
      }

      const credentials = await this.credentialService.getCredentials({
        businessId: input.businessId,
        environment: input.environment,
      });

      try {
        purchaseUrl = configEnv.getPayWayUrls(input.environment).purchase;
      } catch {
        throw new AppError(
          "PayWay endpoint is not configured for this environment.",
          503,
        );
      }

      const purchaseService = this.purchaseServiceFactory(
        credentials.apiKey,
      );

      const payload = purchaseService.buildPurchasePayload({
        ...input.purchase,
        merchant_id: credentials.merchantId,
      });

      formData = new FormData();

      for (const [key, value] of Object.entries(payload)) {
        formData.append(key, value);
      }
    } catch (error) {
      if (error instanceof PayWayPreflightError) {
        throw error;
      }

      throw new PayWayPreflightError(error);
    }

    let response: Response;

    try {
      response = await this.fetchClient(purchaseUrl, {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new AppError(
        "Unable to reach PayWay. Transaction status must be verified before retrying.",
        502,
      );
    }

    if (!response.ok) {
      throw new AppError(
        `PayWay request failed with HTTP status ${response.status}.`,
        502,
      );
    }

    let providerResponse: unknown;

    try {
      providerResponse = await response.json();
    } catch {
      throw new AppError(
        "PayWay returned an invalid response.",
        502,
      );
    }

    if (
      typeof providerResponse !== "object" ||
      providerResponse === null ||
      Array.isArray(providerResponse)
    ) {
      throw new AppError(
        "PayWay returned an unexpected response format.",
        502,
      );
    }

    const providerStatus = (
      providerResponse as Record<string, unknown>
    ).status;

    if (
      typeof providerStatus !== "object" ||
      providerStatus === null ||
      Array.isArray(providerStatus) ||
      !("code" in providerStatus) ||
      providerStatus.code !== "00"
    ) {
      throw new AppError(
        "PayWay could not create the KHQR payment.",
        502,
      );
    }

    return providerResponse as PayWayProviderResponse;
  }
}

export default new PayWayCheckoutService();
