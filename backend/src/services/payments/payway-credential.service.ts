import BusinessPaymentConfig, {
  type PaymentConfigEnvironment,
} from "../../models/business-payment-config.model";
import AppError from "../../shared/errors/app.error";
import paymentCredentialEncryptionService from
  "./credential-encryption.service";

export interface PayWayCredentialInput {
  businessId: string;
  environment: PaymentConfigEnvironment;
}

export interface PayWayCredentials {
  businessId: string;
  environment: PaymentConfigEnvironment;
  merchantId: string;
  apiKey: string;
}

export class PayWayCredentialService {
  constructor(
    private readonly configModel = BusinessPaymentConfig,
    private readonly encryptionService = paymentCredentialEncryptionService,
  ) {}

  async getCredentials(
    input: PayWayCredentialInput,
  ): Promise<PayWayCredentials> {
    const { businessId, environment } = input;

    if (!businessId?.trim()) {
      throw new AppError("Business ID is required", 400);
    }

    const configuration = await this.configModel
      .findOne({
        businessId,
        provider: "payway",
        environment,
      })
      .select("+encryptedApiKey");

    if (!configuration) {
      throw new AppError(
        "PayWay configuration not found for this business and environment",
        404,
      );
    }

    if (configuration.status !== "active") {
      throw new AppError(
        "PayWay configuration is disabled",
        403,
      );
    }

    if (!configuration.merchantId?.trim()) {
      throw new AppError("PayWay Merchant ID is not configured", 400);
    }

    let apiKey: string;

    try {
      apiKey = this.encryptionService.decrypt(
        configuration.encryptedApiKey,
      );
    } catch {
      throw new AppError(
        "Unable to load PayWay credentials",
        500,
      );
    }

    if (!apiKey.trim()) {
      throw new AppError("PayWay API Key is invalid", 500);
    }

    return {
      businessId,
      environment,
      merchantId: configuration.merchantId,
      apiKey,
    };
  }
}

export default new PayWayCredentialService();
