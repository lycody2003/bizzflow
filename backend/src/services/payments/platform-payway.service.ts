import platformPaymentConfigService from "./platform-payment-config.service";
import {
  PayWayCheckoutService,
} from "./payway-checkout.service";
import {
  PayWayCloseTransactionService,
} from "./payway-close-transaction.service";
import {
  PayWayTransactionVerificationService,
} from "./payway-transaction-verification.service";

interface PlatformCredentialInput {
  businessId: string;
  environment: "sandbox" | "production";
}

/**
 * PayWay's lower-level services expect a credential lookup scoped by a
 * business. For subscription billing, the merchant account belongs to the
 * platform instead, so this adapter resolves the platform configuration.
 */
class PlatformPayWayCredentialService {
  async getCredentials(input: PlatformCredentialInput) {
    const credentials = await platformPaymentConfigService.getCredentials(
      input.environment,
    );

    return {
      businessId: input.businessId || "platform",
      environment: input.environment,
      merchantId: credentials.merchantId,
      apiKey: credentials.apiKey,
    };
  }
}

export const platformPayWayCredentialService =
  new PlatformPayWayCredentialService();

export const platformPayWayCheckoutService = new PayWayCheckoutService(
  platformPayWayCredentialService as any,
);

export const platformPayWayTransactionVerificationService =
  new PayWayTransactionVerificationService(
    platformPayWayCredentialService as any,
  );

export const platformPayWayCloseTransactionService =
  new PayWayCloseTransactionService(platformPayWayCredentialService as any);

export default {
  credentialService: platformPayWayCredentialService,
  checkout: platformPayWayCheckoutService,
  verification: platformPayWayTransactionVerificationService,
  close: platformPayWayCloseTransactionService,
};
