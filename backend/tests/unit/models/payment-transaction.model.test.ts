import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import PaymentTransaction from "../../../src/models/payment-transaction.model";

const validPayload = () => ({
  businessId: new mongoose.Types.ObjectId(),
  saleId: new mongoose.Types.ObjectId(),
  provider: "payway",
  amount: mongoose.Types.Decimal128.fromString("10.50"),
  currency: "USD",
  idempotencyKey: "payment-attempt-001",
});

describe("PaymentTransaction Model", () => {
  it("should validate a valid payment transaction", () => {
    const transaction = new PaymentTransaction(validPayload());

    expect(transaction.validateSync()).toBeUndefined();
  });

  it("should require businessId", () => {
    const payload = validPayload();
    delete (payload as Partial<typeof payload>).businessId;

    const transaction = new PaymentTransaction(payload);
    const error = transaction.validateSync();

    expect(error?.errors.businessId).toBeDefined();
  });

  it("should require saleId", () => {
    const payload = validPayload();
    delete (payload as Partial<typeof payload>).saleId;

    const transaction = new PaymentTransaction(payload);
    const error = transaction.validateSync();

    expect(error?.errors.saleId).toBeDefined();
  });

  it("should reject an unsupported provider", () => {
    const transaction = new PaymentTransaction({
      ...validPayload(),
      provider: "unknown",
    });

    expect(transaction.validateSync()?.errors.provider).toBeDefined();
  });

  it("should reject an unsupported currency", () => {
    const transaction = new PaymentTransaction({
      ...validPayload(),
      currency: "EUR",
    });

    expect(transaction.validateSync()?.errors.currency).toBeDefined();
  });

  it("should reject an unsupported payment status", () => {
    const transaction = new PaymentTransaction({
      ...validPayload(),
      status: "processing",
    });

    expect(transaction.validateSync()?.errors.status).toBeDefined();
  });

  it("should reject an unsupported sale completion status", () => {
    const transaction = new PaymentTransaction({
      ...validPayload(),
      saleCompletionStatus: "failed",
    });

    expect(
      transaction.validateSync()?.errors.saleCompletionStatus,
    ).toBeDefined();
  });

  it("should require idempotencyKey", () => {
    const payload = validPayload();
    delete (payload as Partial<typeof payload>).idempotencyKey;

    const transaction = new PaymentTransaction(payload);

    expect(
      transaction.validateSync()?.errors.idempotencyKey,
    ).toBeDefined();
  });

  it("should reject a zero payment amount", () => {
    const transaction = new PaymentTransaction({
      ...validPayload(),
      amount: mongoose.Types.Decimal128.fromString("0"),
    });

    expect(transaction.validateSync()?.errors.amount).toBeDefined();
  });

  it("should reject a negative payment amount", () => {
    const transaction = new PaymentTransaction({
      ...validPayload(),
      amount: mongoose.Types.Decimal128.fromString("-1.00"),
    });

    expect(transaction.validateSync()?.errors.amount).toBeDefined();
  });

  it("should store merchant transaction ID and KHQR string", () => {
    const transaction = new PaymentTransaction({
      ...validPayload(),
      merchantTransactionId: "BIZSALE123",
      qrString: "TEST_KHQR_PAYLOAD",
    });

    expect(transaction.validateSync()).toBeUndefined();
    expect(transaction.merchantTransactionId).toBe("BIZSALE123");
    expect(transaction.qrString).toBe("TEST_KHQR_PAYLOAD");
  });

  it("should default merchant transaction ID and QR string to null", () => {
    const transaction = new PaymentTransaction(validPayload());

    expect(transaction.merchantTransactionId).toBeNull();
    expect(transaction.qrString).toBeNull();
  });

  it("should default payment and sale completion statuses to pending", () => {
    const transaction = new PaymentTransaction(validPayload());

    expect(transaction.status).toBe("pending");
    expect(transaction.saleCompletionStatus).toBe("pending");
  });
});
