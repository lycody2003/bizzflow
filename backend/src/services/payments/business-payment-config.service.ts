import Business from "@models/business.model";
import BusinessPaymentConfig, {
  type PaymentConfigEnvironment,
} from "@models/business-payment-config.model";
import configEnv from "@configs/env";
import AppError from "@shared-errors/app.error";
import paymentCredentialEncryptionService from
  "@services/payments/credential-encryption.service";
import payWayConnectionVerificationService from
  "@services/payments/payway-connection-verification.service";

export interface SaveBusinessPaymentCredentialsInput {
  environment: PaymentConfigEnvironment;
  merchantId: string;
  apiKey: string;
}

export interface BusinessPaymentConfiguration {
  id: string;
  provider: "payway";
  environment: PaymentConfigEnvironment;
  merchantId: string;
  status: "active" | "disabled";
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentAvailability {
  available: boolean;
  environment: PaymentConfigEnvironment;
  status: "active" | "disabled" | "not_configured";
}

class BusinessPaymentConfigService {
  private async verifyBusinessOwnership(
    userId: string,
    businessId: string,
  ): Promise<void> {
    const business = await Business.findOne({
      _id: businessId,
      ownerId: userId,
    });

    if (!business) {
      throw new AppError("Business not found", 404);
    }
  }

  private toSafeConfiguration(
    config: {
      _id: { toString(): string };
      provider: "payway";
      environment: PaymentConfigEnvironment;
      merchantId: string;
      status: "active" | "disabled";
      createdAt: Date;
      updatedAt: Date;
    },
  ): BusinessPaymentConfiguration {
    return {
      id: config._id.toString(),
      provider: config.provider,
      environment: config.environment,
      merchantId: config.merchantId,
      status: config.status,
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
    };
  }

  async saveCredentials(
    userId: string,
    businessId: string,
    input: SaveBusinessPaymentCredentialsInput,
  ): Promise<BusinessPaymentConfiguration> {
    await this.verifyBusinessOwnership(userId, businessId);

    const merchantId = input.merchantId.trim();

    if (!merchantId) {
      throw new AppError("PayWay Merchant ID is required", 400);
    }

    if (typeof input.apiKey !== "string" || !input.apiKey.trim()) {
      throw new AppError("PayWay API Key is required", 400);
    }

    const encryptedApiKey =
      paymentCredentialEncryptionService.encrypt(input.apiKey);

    const config = await BusinessPaymentConfig.findOneAndUpdate(
      {
        businessId,
        provider: "payway",
        environment: input.environment,
      },
      {
        $set: {
          merchantId,
          encryptedApiKey,
          status: "disabled",
        },
        $setOnInsert: {
          businessId,
          provider: "payway",
          environment: input.environment,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );

    if (!config) {
      throw new AppError("Unable to save PayWay configuration", 500);
    }

    return this.toSafeConfiguration(config);
  }

  async getConfiguration(
    userId: string,
    businessId: string,
    environment: PaymentConfigEnvironment,
  ): Promise<BusinessPaymentConfiguration | null> {
    await this.verifyBusinessOwnership(userId, businessId);

    const config = await BusinessPaymentConfig.findOne({
      businessId,
      provider: "payway",
      environment,
    });

    if (!config) {
      return null;
    }

    return this.toSafeConfiguration(config);
  }

  async getPaymentAvailability(
    _userId: string,
    businessId: string,
  ): Promise<PaymentAvailability> {
    const business = await Business.findOne({
      _id: businessId,
      status: "active",
    });

    if (!business) {
      throw new AppError("Business not found.", 404);
    }

    const environment = configEnv.PAYWAY_ENVIRONMENT;

    const configuration = await BusinessPaymentConfig.findOne({
      businessId,
      provider: "payway",
      environment,
    });

    if (!configuration) {
      return {
        available: false,
        environment,
        status: "not_configured",
      };
    }

    return {
      available:
        configEnv.PAYWAY_ENABLED && configuration.status === "active",
      environment,
      status: configuration.status,
    };
  }

  async activateConfiguration(
    userId: string,
    businessId: string,
    environment: PaymentConfigEnvironment,
  ): Promise<BusinessPaymentConfiguration> {
    await this.verifyBusinessOwnership(userId, businessId);

    const configuration = await BusinessPaymentConfig.findOne({
      businessId,
      provider: "payway",
      environment,
    }).select("+encryptedApiKey");

    if (!configuration) {
      throw new AppError(
        "Save PayWay credentials before activating this environment.",
        404,
      );
    }

    let apiKey: string;

    try {
      apiKey = paymentCredentialEncryptionService.decrypt(
        configuration.encryptedApiKey,
      );
    } catch {
      throw new AppError("Unable to load PayWay credentials.", 500);
    }

    await payWayConnectionVerificationService.verifyCredentials({
      environment,
      merchantId: configuration.merchantId,
      apiKey,
    });

    const activated = await BusinessPaymentConfig.findOneAndUpdate(
      {
        _id: configuration._id,
        businessId,
        provider: "payway",
        environment,
        merchantId: configuration.merchantId,
        encryptedApiKey: configuration.encryptedApiKey,
      },
      { $set: { status: "active" } },
      { new: true, runValidators: true },
    );

    if (!activated) {
      throw new AppError(
        "PayWay credentials changed during verification. Save and verify them again.",
        409,
      );
    }

    return this.toSafeConfiguration(activated);
  }

  async deactivateConfiguration(
    userId: string,
    businessId: string,
    environment: PaymentConfigEnvironment,
  ): Promise<BusinessPaymentConfiguration> {
    await this.verifyBusinessOwnership(userId, businessId);

    const configuration = await BusinessPaymentConfig.findOneAndUpdate(
      {
        businessId,
        provider: "payway",
        environment,
      },
      { $set: { status: "disabled" } },
      { new: true, runValidators: true },
    );

    if (!configuration) {
      throw new AppError(
        "PayWay configuration not found for this business and environment.",
        404,
      );
    }

    return this.toSafeConfiguration(configuration);
  }
}

export default new BusinessPaymentConfigService();
