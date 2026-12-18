import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import BusinessPaymentConfig from
  "../../../src/models/business-payment-config.model";

const validPayload = () => ({
  businessId: new mongoose.Types.ObjectId(),
  provider: "payway",
  environment: "sandbox",
  merchantId: "sandbox-merchant-001",
  encryptedApiKey: "v1.encrypted-payload",
});

describe("BusinessPaymentConfig Model", () => {
  it("should validate a valid PayWay configuration", () => {
    const config = new BusinessPaymentConfig(validPayload());

    expect(config.validateSync()).toBeUndefined();
  });

  it("should require businessId", () => {
    const payload = validPayload();
    delete (payload as Partial<typeof payload>).businessId;

    const config = new BusinessPaymentConfig(payload);

    expect(config.validateSync()?.errors.businessId).toBeDefined();
  });

  it("should require merchantId", () => {
    const payload = validPayload();
    delete (payload as Partial<typeof payload>).merchantId;

    const config = new BusinessPaymentConfig(payload);

    expect(config.validateSync()?.errors.merchantId).toBeDefined();
  });

  it("should require encryptedApiKey", () => {
    const payload = validPayload();
    delete (payload as Partial<typeof payload>).encryptedApiKey;

    const config = new BusinessPaymentConfig(payload);

    expect(config.validateSync()?.errors.encryptedApiKey).toBeDefined();
  });

  it("should reject an unsupported provider", () => {
    const config = new BusinessPaymentConfig({
      ...validPayload(),
      provider: "unknown",
    });

    expect(config.validateSync()?.errors.provider).toBeDefined();
  });

  it("should reject an unsupported environment", () => {
    const config = new BusinessPaymentConfig({
      ...validPayload(),
      environment: "staging",
    });

    expect(config.validateSync()?.errors.environment).toBeDefined();
  });

  it("should reject an unsupported status", () => {
    const config = new BusinessPaymentConfig({
      ...validPayload(),
      status: "pending",
    });

    expect(config.validateSync()?.errors.status).toBeDefined();
  });

  it("should default status to disabled", () => {
    const config = new BusinessPaymentConfig(validPayload());

    expect(config.status).toBe("disabled");
  });

  it("should trim merchantId", () => {
    const config = new BusinessPaymentConfig({
      ...validPayload(),
      merchantId: "  merchant-001  ",
    });

    expect(config.merchantId).toBe("merchant-001");
  });

  it("should hide encryptedApiKey from default queries", () => {
    const pathOptions =
      BusinessPaymentConfig.schema.path("encryptedApiKey").options;

    expect(pathOptions.select).toBe(false);
  });

  it("should define a unique index per business, provider and environment", () => {
    const indexes = BusinessPaymentConfig.schema.indexes();

    const uniqueIndex = indexes.find(
      ([keys, options]) =>
        options.name ===
        "unique_business_payment_provider_environment" &&
        options.unique === true &&
        keys.businessId === 1 &&
        keys.provider === 1 &&
        keys.environment === 1,
    );

    expect(uniqueIndex).toBeDefined();
  });
});
