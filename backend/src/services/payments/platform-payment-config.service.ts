import configEnv from "@configs/env";
import PlatformPaymentConfig, {
  type PlatformPaymentConfigStatus,
  type PlatformPaymentEnvironment,
} from "@models/platform-payment-config.model";
import AppError from "@shared-errors/app.error";
import paymentCredentialEncryptionService from "@services/payments/credential-encryption.service";
import payWayConnectionVerificationService from "@services/payments/payway-connection-verification.service";

export interface PlatformPaymentConfiguration {
  id: string;
  provider: "payway";
  environment: PlatformPaymentEnvironment;
  merchantId: string;
  status: PlatformPaymentConfigStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlatformPaymentAvailability {
  available: boolean;
  environment: PlatformPaymentEnvironment;
  status: "active" | "disabled" | "not_configured";
}

export interface PlatformPaymentCredentials {
  environment: PlatformPaymentEnvironment;
  merchantId: string;
  apiKey: string;
}

class PlatformPaymentConfigService {
  private toSafeConfiguration(config: any): PlatformPaymentConfiguration {
    return {
      id: String(config._id),
      provider: "payway",
      environment: config.environment,
      merchantId: config.merchantId,
      status: config.status,
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
    };
  }

  async getConfiguration(
    environment: PlatformPaymentEnvironment,
  ): Promise<PlatformPaymentConfiguration | null> {
    const config: any = await PlatformPaymentConfig.findOne({
      provider: "payway",
      environment,
    }).lean();

    return config ? this.toSafeConfiguration(config) : null;
  }

  async saveCredentials(input: {
    environment: PlatformPaymentEnvironment;
    merchantId: string;
    apiKey: string;
  }): Promise<PlatformPaymentConfiguration> {
    const merchantId = input.merchantId.trim();

    if (!merchantId) {
      throw new AppError("PayWay Merchant ID is required.", 400);
    }

    if (typeof input.apiKey !== "string" || !input.apiKey.trim()) {
      throw new AppError("PayWay API Key is required.", 400);
    }

    const encryptedApiKey = paymentCredentialEncryptionService.encrypt(
      input.apiKey,
    );

    const config: any = await PlatformPaymentConfig.findOneAndUpdate(
      { provider: "payway", environment: input.environment },
      {
        $set: {
          merchantId,
          encryptedApiKey,
          status: "disabled",
        },
        $setOnInsert: {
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
    ).lean();

    if (!config) {
      throw new AppError("Unable to save platform PayWay configuration.", 500);
    }

    return this.toSafeConfiguration(config);
  }

  async activateConfiguration(
    environment: PlatformPaymentEnvironment,
  ): Promise<PlatformPaymentConfiguration> {
    const configuration: any = await PlatformPaymentConfig.findOne({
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
      throw new AppError("Unable to load platform PayWay credentials.", 500);
    }

    await payWayConnectionVerificationService.verifyCredentials({
      environment,
      merchantId: configuration.merchantId,
      apiKey,
    });

    const activated: any = await PlatformPaymentConfig.findOneAndUpdate(
      {
        _id: configuration._id,
        provider: "payway",
        environment,
        merchantId: configuration.merchantId,
        encryptedApiKey: configuration.encryptedApiKey,
      },
      { $set: { status: "active" } },
      { new: true, runValidators: true },
    ).lean();

    if (!activated) {
      throw new AppError(
        "Platform PayWay credentials changed during verification. Save and verify them again.",
        409,
      );
    }

    return this.toSafeConfiguration(activated);
  }

  async deactivateConfiguration(
    environment: PlatformPaymentEnvironment,
  ): Promise<PlatformPaymentConfiguration> {
    const configuration: any = await PlatformPaymentConfig.findOneAndUpdate(
      { provider: "payway", environment },
      { $set: { status: "disabled" } },
      { new: true, runValidators: true },
    ).lean();

    if (!configuration) {
      throw new AppError(
        "Platform PayWay configuration not found for this environment.",
        404,
      );
    }

    return this.toSafeConfiguration(configuration);
  }

  async getPaymentAvailability(): Promise<PlatformPaymentAvailability> {
    const environment = configEnv.PAYWAY_ENVIRONMENT;

    const configuration = await PlatformPaymentConfig.findOne({
      provider: "payway",
      environment,
    })
      .select("status")
      .lean();

    if (!configuration) {
      return {
        available: false,
        environment,
        status: "not_configured",
      };
    }

    const status = (configuration as any).status as
      | "active"
      | "disabled";

    return {
      available: configEnv.PAYWAY_ENABLED && status === "active",
      environment,
      status,
    };
  }

  async getCredentials(
    environment: PlatformPaymentEnvironment = configEnv.PAYWAY_ENVIRONMENT,
  ): Promise<PlatformPaymentCredentials> {
    const configuration: any = await PlatformPaymentConfig.findOne({
      provider: "payway",
      environment,
    }).select("+encryptedApiKey");

    if (!configuration) {
      throw new AppError(
        "Platform PayWay configuration not found for this environment.",
        404,
      );
    }

    if (configuration.status !== "active") {
      throw new AppError("Platform PayWay configuration is disabled.", 403);
    }

    if (!configuration.merchantId?.trim()) {
      throw new AppError("Platform PayWay Merchant ID is not configured.", 400);
    }

    let apiKey: string;

    try {
      apiKey = paymentCredentialEncryptionService.decrypt(
        configuration.encryptedApiKey,
      );
    } catch {
      throw new AppError("Unable to load platform PayWay credentials.", 500);
    }

    if (!apiKey.trim()) {
      throw new AppError("Platform PayWay API Key is invalid.", 500);
    }

    return {
      environment,
      merchantId: configuration.merchantId,
      apiKey,
    };
  }
}

export default new PlatformPaymentConfigService();
