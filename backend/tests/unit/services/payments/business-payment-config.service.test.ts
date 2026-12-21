import { Types } from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Business from "../../../../src/models/business.model";
import BusinessPaymentConfig from "../../../../src/models/business-payment-config.model";
import configEnv from "../../../../src/configs/env";
import service from "../../../../src/services/payments/business-payment-config.service";
import paymentCredentialEncryptionService from
  "../../../../src/services/payments/credential-encryption.service";
import payWayConnectionVerificationService from
  "../../../../src/services/payments/payway-connection-verification.service";

const USER_ID = new Types.ObjectId().toString();
const BUSINESS_ID = new Types.ObjectId().toString();

const encryptedApiKey = "v1.encrypted-example";

const configuration = {
  _id: new Types.ObjectId(),
  provider: "payway" as const,
  environment: "sandbox" as const,
  merchantId: "merchant-001",
  encryptedApiKey,
  status: "disabled" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("BusinessPaymentConfigService", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects users who do not own the business", async () => {
    const findConfigSpy = vi.spyOn(BusinessPaymentConfig, "findOne");
    vi.spyOn(Business, "findOne").mockResolvedValue(null);

    await expect(
      service.getConfiguration(USER_ID, BUSINESS_ID, "sandbox"),
    ).rejects.toMatchObject({
      message: "Business not found",
      statusCode: 404,
    });

    expect(findConfigSpy).not.toHaveBeenCalled();
  });

  it("saves encrypted credentials for the owner's business", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);

    const encryptSpy = vi
      .spyOn(paymentCredentialEncryptionService, "encrypt")
      .mockReturnValue(encryptedApiKey);

    const updateSpy = vi
      .spyOn(BusinessPaymentConfig, "findOneAndUpdate")
      .mockResolvedValue(configuration as never);

    const result = await service.saveCredentials(
      USER_ID,
      BUSINESS_ID,
      {
        environment: "sandbox",
        merchantId: " merchant-001 ",
        apiKey: "sandbox-secret",
      },
    );

    expect(encryptSpy).toHaveBeenCalledWith("sandbox-secret");

    expect(updateSpy).toHaveBeenCalledWith(
      {
        businessId: BUSINESS_ID,
        provider: "payway",
        environment: "sandbox",
      },
      expect.objectContaining({
        $set: expect.objectContaining({
          merchantId: "merchant-001",
          encryptedApiKey,
          status: "disabled",
        }),
      }),
      expect.objectContaining({
        new: true,
        upsert: true,
        runValidators: true,
      }),
    );

    expect(result).not.toHaveProperty("encryptedApiKey");
    expect(result).not.toHaveProperty("apiKey");
    expect(result.status).toBe("disabled");
  });

  it("rejects an empty Merchant ID", async () => {
    const updateConfigSpy = vi.spyOn(BusinessPaymentConfig, "findOneAndUpdate");
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);

    await expect(
      service.saveCredentials(USER_ID, BUSINESS_ID, {
        environment: "sandbox",
        merchantId: "  ",
        apiKey: "sandbox-secret",
      }),
    ).rejects.toMatchObject({
      message: "PayWay Merchant ID is required",
      statusCode: 400,
    });

    expect(updateConfigSpy).not.toHaveBeenCalled();
  });

  it("rejects an empty API Key", async () => {
    const updateConfigSpy = vi.spyOn(BusinessPaymentConfig, "findOneAndUpdate");
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);

    await expect(
      service.saveCredentials(USER_ID, BUSINESS_ID, {
        environment: "sandbox",
        merchantId: "merchant-001",
        apiKey: " ",
      }),
    ).rejects.toMatchObject({
      message: "PayWay API Key is required",
      statusCode: 400,
    });

    expect(updateConfigSpy).not.toHaveBeenCalled();
  });

  it("returns safe configuration metadata without secrets", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);
    vi.spyOn(BusinessPaymentConfig, "findOne")
      .mockResolvedValue(configuration as never);

    const result = await service.getConfiguration(
      USER_ID,
      BUSINESS_ID,
      "sandbox",
    );

    expect(result).toMatchObject({
      provider: "payway",
      environment: "sandbox",
      merchantId: "merchant-001",
      status: "disabled",
    });

    expect(result).not.toHaveProperty("encryptedApiKey");
    expect(result).not.toHaveProperty("apiKey");
  });

  it("returns null when no configuration exists", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);
    vi.spyOn(BusinessPaymentConfig, "findOne").mockResolvedValue(null);

    await expect(
      service.getConfiguration(USER_ID, BUSINESS_ID, "production"),
    ).resolves.toBeNull();
  });

  it("reports not configured when the active environment has no PayWay setup", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);
    vi.spyOn(BusinessPaymentConfig, "findOne").mockResolvedValue(null);

    await expect(
      service.getPaymentAvailability(USER_ID, BUSINESS_ID),
    ).resolves.toEqual({
      available: false,
      environment: configEnv.PAYWAY_ENVIRONMENT,
      status: "not_configured",
    });
  });

  it("reports an active PayWay configuration as available", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);
    vi.spyOn(BusinessPaymentConfig, "findOne").mockResolvedValue({
      ...configuration,
      status: "active",
    } as never);

    await expect(
      service.getPaymentAvailability(USER_ID, BUSINESS_ID),
    ).resolves.toEqual({
      available: true,
      environment: configEnv.PAYWAY_ENVIRONMENT,
      status: "active",
    });
  });

  it("reports a disabled PayWay configuration as unavailable", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);
    vi.spyOn(BusinessPaymentConfig, "findOne").mockResolvedValue(
      configuration as never,
    );

    await expect(
      service.getPaymentAvailability(USER_ID, BUSINESS_ID),
    ).resolves.toEqual({
      available: false,
      environment: configEnv.PAYWAY_ENVIRONMENT,
      status: "disabled",
    });
  });

  it("verifies credentials before activating a configuration", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);

    const select = vi.fn().mockResolvedValue(configuration as never);
    vi.spyOn(BusinessPaymentConfig, "findOne").mockReturnValue({
      select,
    } as never);

    const decryptSpy = vi
      .spyOn(paymentCredentialEncryptionService, "decrypt")
      .mockReturnValue("sandbox-secret");

    const verifySpy = vi
      .spyOn(payWayConnectionVerificationService, "verifyCredentials")
      .mockResolvedValue(undefined);

    const activeConfiguration = {
      ...configuration,
      status: "active" as const,
    };
    const updateSpy = vi
      .spyOn(BusinessPaymentConfig, "findOneAndUpdate")
      .mockResolvedValue(activeConfiguration as never);

    const result = await service.activateConfiguration(
      USER_ID,
      BUSINESS_ID,
      "sandbox",
    );

    expect(select).toHaveBeenCalledWith("+encryptedApiKey");
    expect(decryptSpy).toHaveBeenCalledWith(encryptedApiKey);
    expect(verifySpy).toHaveBeenCalledWith({
      environment: "sandbox",
      merchantId: "merchant-001",
      apiKey: "sandbox-secret",
    });
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: configuration._id,
        businessId: BUSINESS_ID,
        provider: "payway",
        environment: "sandbox",
      }),
      { $set: { status: "active" } },
      { new: true, runValidators: true },
    );
    expect(result.status).toBe("active");
    expect(result).not.toHaveProperty("apiKey");
    expect(result).not.toHaveProperty("encryptedApiKey");
  });

  it("does not activate when credential verification fails", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);

    vi.spyOn(BusinessPaymentConfig, "findOne").mockReturnValue({
      select: vi.fn().mockResolvedValue(configuration as never),
    } as never);
    vi.spyOn(paymentCredentialEncryptionService, "decrypt").mockReturnValue(
      "sandbox-secret",
    );
    vi.spyOn(
      payWayConnectionVerificationService,
      "verifyCredentials",
    ).mockRejectedValue(new Error("PayWay rejected the credentials."));

    const updateSpy = vi.spyOn(BusinessPaymentConfig, "findOneAndUpdate");

    await expect(
      service.activateConfiguration(USER_ID, BUSINESS_ID, "sandbox"),
    ).rejects.toThrow("PayWay rejected the credentials.");

    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("rejects activation when no credentials have been saved", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);
    vi.spyOn(BusinessPaymentConfig, "findOne").mockReturnValue({
      select: vi.fn().mockResolvedValue(null),
    } as never);

    await expect(
      service.activateConfiguration(USER_ID, BUSINESS_ID, "sandbox"),
    ).rejects.toMatchObject({
      statusCode: 404,
      message: "Save PayWay credentials before activating this environment.",
    });
  });

  it("does not activate credentials that changed during verification", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);
    vi.spyOn(BusinessPaymentConfig, "findOne").mockReturnValue({
      select: vi.fn().mockResolvedValue(configuration as never),
    } as never);
    vi.spyOn(paymentCredentialEncryptionService, "decrypt").mockReturnValue(
      "sandbox-secret",
    );
    vi.spyOn(
      payWayConnectionVerificationService,
      "verifyCredentials",
    ).mockResolvedValue(undefined);

    const updateSpy = vi
      .spyOn(BusinessPaymentConfig, "findOneAndUpdate")
      .mockResolvedValue(null);

    await expect(
      service.activateConfiguration(USER_ID, BUSINESS_ID, "sandbox"),
    ).rejects.toMatchObject({
      statusCode: 409,
      message:
        "PayWay credentials changed during verification. Save and verify them again.",
    });

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: configuration._id,
        merchantId: configuration.merchantId,
        encryptedApiKey: configuration.encryptedApiKey,
      }),
      { $set: { status: "active" } },
      { new: true, runValidators: true },
    );
  });

  it("deactivates a saved configuration", async () => {
    vi.spyOn(Business, "findOne").mockResolvedValue({} as never);

    const updateSpy = vi
      .spyOn(BusinessPaymentConfig, "findOneAndUpdate")
      .mockResolvedValue(configuration as never);

    const result = await service.deactivateConfiguration(
      USER_ID,
      BUSINESS_ID,
      "sandbox",
    );

    expect(updateSpy).toHaveBeenCalledWith(
      {
        businessId: BUSINESS_ID,
        provider: "payway",
        environment: "sandbox",
      },
      { $set: { status: "disabled" } },
      { new: true, runValidators: true },
    );
    expect(result.status).toBe("disabled");
  });
});
