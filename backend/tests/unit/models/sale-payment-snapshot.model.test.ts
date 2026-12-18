import mongoose from "mongoose";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import Sale from "../../../src/models/sale.model";

const objectId = () => new mongoose.Types.ObjectId();

function createSale(payment: Record<string, unknown>) {
  return new Sale({
    businessId: objectId(),
    createdBy: objectId(),
    status: "completed",
    items: [],
    subtotal: "10",
    discountTotal: "0",
    taxTotal: "0",
    grandTotal: "10",
    currency: "USD",
    refundedAmount: "0",
    payments: [
      {
        amount: "10",
        method: "cash",
        note: null,
        paidAt: new Date(),
        paidBy: objectId(),
        paymentTransactionId: null,
        ...payment,
      },
    ],
  });
}

describe("Sale payment snapshot schema", () => {
  beforeAll(async () => {
    // Model validation is local; no MongoDB connection is required.
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it("accepts cash payment with paidBy and no transaction reference", async () => {
    const sale = createSale({ method: "cash" });
    await expect(sale.validate()).resolves.toBeUndefined();
  });

  it("accepts legacy bank_transfer payment", async () => {
    const sale = createSale({ method: "bank_transfer" });
    await expect(sale.validate()).resolves.toBeUndefined();
  });

  it("accepts legacy other payment", async () => {
    const sale = createSale({ method: "other" });
    await expect(sale.validate()).resolves.toBeUndefined();
  });

  it("accepts PayWay snapshot with transaction reference and null paidBy", async () => {
    const sale = createSale({
      method: "payway",
      paidBy: null,
      paymentTransactionId: objectId(),
    });
    await expect(sale.validate()).resolves.toBeUndefined();
  });

  it("rejects PayWay snapshot without transaction reference", async () => {
    const sale = createSale({
      method: "payway",
      paidBy: null,
      paymentTransactionId: null,
    });
    await expect(sale.validate()).rejects.toThrow();
  });

  it("rejects cash payment without paidBy", async () => {
    const sale = createSale({
      method: "cash",
      paidBy: null,
      paymentTransactionId: null,
    });
    await expect(sale.validate()).rejects.toThrow();
  });

  it("accepts historical payment without transaction reference", async () => {
    const sale = createSale({
      method: "cash",
      paymentTransactionId: null,
    });
    await expect(sale.validate()).resolves.toBeUndefined();
  });

  it("rejects non-PayWay payment with a transaction reference", async () => {
    const sale = createSale({
      method: "cash",
      paymentTransactionId: objectId(),
    });
    await expect(sale.validate()).rejects.toThrow();
  });

  it("rejects PayWay snapshot with a non-null paidBy", async () => {
    const sale = createSale({
      method: "payway",
      paidBy: objectId(),
      paymentTransactionId: objectId(),
    });
    await expect(sale.validate()).rejects.toThrow();
  });
});
