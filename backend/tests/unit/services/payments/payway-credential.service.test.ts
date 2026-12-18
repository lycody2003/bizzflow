import { afterEach, describe, expect, it, vi } from "vitest";

import BusinessPaymentConfig from
  "../../../../src/models/business-payment-config.model";
import AppError from "../../../../src/shared/errors/app.error";
import paymentCredentialEncryptionService from
  "../../../../src/services/payments/credential-encryption.service";
import {
  PayWayCredentialService,
} from "../../../../src/services/payments/payway-credential.service";

describe("PayWayCredentialService", () => {
  const businessId = "507f1f77bcf86cd799439011";
  const apiKey = "test-payway-api-key";

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const createService = () => new PayWayCredentialService();

  const createConfiguration = (overrides = {}) => ({
    businessId,
    provider: "payway",
    environment: "sandbox",
    merchantId: "sandbox-merchant-001",
    encryptedApiKey: "v1.encrypted-payload",
    status: "active",
    ...overrides,
  });

  const mockConfigurationQuery = (configuration: unknown) => {
    const query = {
      select: vi.fn().mockResolvedValue(configuration),
    };

    vi.spyOn(BusinessPaymentConfig, "findOne")
      .mockReturnValue(query as never);

    return query;
  };

  it("loads and decrypts credentials for the requested business and environment", async () => {
    const configuration = createConfiguration();

    mockConfigurationQuery(configuration);

    const decryptSpy = vi.spyOn(
      paymentCredentialEncryptionService,
      "decrypt",
    ).mockReturnValue(apiKey);

    const result = await createService().getCredentials({
      businessId,
      environment: "sandbox",
    });

    expect(BusinessPaymentConfig.findOne).toHaveBeenCalledWith({
      businessId,
      provider: "payway",
      environment: "sandbox",
    });

    expect(decryptSpy).toHaveBeenCalledWith(
      configuration.encryptedApiKey,
    );

    expect(result).toEqual({
      businessId,
      environment: "sandbox",
      merchantId: "sandbox-merchant-001",
      apiKey,
    });
  });

  it("selects the encrypted API key explicitly", async () => {
    mockConfigurationQuery(createConfiguration());

    vi.spyOn(
      paymentCredentialEncryptionService,
      "decrypt",
    ).mockReturnValue(apiKey);

    await createService().getCredentials({
      businessId,
      environment: "sandbox",
    });

    const query = vi.mocked(BusinessPaymentConfig.findOne).mock.results[0]
      .value as unknown as { select: ReturnType<typeof vi.fn> };

    expect(query.select).toHaveBeenCalledWith("+encryptedApiKey");
  });

  it("rejects a missing configuration", async () => {
    mockConfigurationQuery(null);

    await expect(
      createService().getCredentials({
        businessId,
        environment: "sandbox",
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("rejects a disabled configuration without decrypting credentials", async () => {
    mockConfigurationQuery(
      createConfiguration({ status: "disabled" }),
    );

    const decryptSpy = vi.spyOn(
      paymentCredentialEncryptionService,
      "decrypt",
    );

    await expect(
      createService().getCredentials({
        businessId,
        environment: "sandbox",
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
    });

    expect(decryptSpy).not.toHaveBeenCalled();
  });

  it("rejects an empty business ID", async () => {
    const findOneSpy = vi.spyOn(BusinessPaymentConfig, "findOne");

    await expect(
      createService().getCredentials({
        businessId: " ",
        environment: "sandbox",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(findOneSpy).not.toHaveBeenCalled();
  });

  it("rejects a configuration without a merchant ID", async () => {
    mockConfigurationQuery(
      createConfiguration({ merchantId: " " }),
    );

    await expect(
      createService().getCredentials({
        businessId,
        environment: "sandbox",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("does not expose encryption errors or credential values in its error message", async () => {
    mockConfigurationQuery(createConfiguration());

    vi.spyOn(
      paymentCredentialEncryptionService,
      "decrypt",
    ).mockImplementation(() => {
      throw new Error("sensitive encryption details");
    });

    await expect(
      createService().getCredentials({
        businessId,
        environment: "sandbox",
      }),
    ).rejects.toThrow("Unable to load PayWay credentials");
  });

  it("rejects an empty decrypted API key", async () => {
    mockConfigurationQuery(createConfiguration());

    vi.spyOn(
      paymentCredentialEncryptionService,
      "decrypt",
    ).mockReturnValue(" ");

    await expect(
      createService().getCredentials({
        businessId,
        environment: "sandbox",
      }),
    ).rejects.toMatchObject({
      statusCode: 500,
    });
  });

  it("loads Production credentials independently from Sandbox", async () => {
    mockConfigurationQuery(
      createConfiguration({
        environment: "production",
        merchantId: "production-merchant-001",
      }),
    );

    vi.spyOn(
      paymentCredentialEncryptionService,
      "decrypt",
    ).mockReturnValue("production-api-key");

    const result = await createService().getCredentials({
      businessId,
      environment: "production",
    });

    expect(BusinessPaymentConfig.findOne).toHaveBeenCalledWith({
      businessId,
      provider: "payway",
      environment: "production",
    });

    expect(result.merchantId).toBe("production-merchant-001");
    expect(result.apiKey).toBe("production-api-key");
  });
});
