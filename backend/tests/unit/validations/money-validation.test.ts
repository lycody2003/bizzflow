import { describe, expect, it } from "vitest";

import salesValidation from "../../../src/validations/sales.validation";
import purchasesValidation from "../../../src/validations/purchases.validation";
import salesCalculation from "../../../src/services/sales/sales-calculation";

const params = { id: "507f1f77bcf86cd799439011" };

describe("monetary input bounds", () => {
  it.each(["1e-10000000", "1e+1000000", "9".repeat(100), "0.0000001"])(
    "rejects unbounded payment amount %s",
    (amount) => {
      const result = salesValidation.payment.safeParse({
        body: { amount, method: "cash" },
        query: {},
        params,
      });

      expect(result.success).toBe(false);
    },
  );

  it("rejects exponent notation in purchase unit costs", () => {
    const result = purchasesValidation.createDraft.safeParse({
      body: {
        items: [
          {
            productId: params.id,
            quantity: 1,
            unitCost: "1e-10000000",
          },
        ],
        currency: "USD",
      },
      query: {},
      params: {},
    });

    expect(result.success).toBe(false);
  });

  it("accepts ordinary decimal payment inputs", () => {
    const salesResult = salesValidation.payment.safeParse({
      body: { amount: "12.50", method: "cash" },
      query: {},
      params,
    });
    const purchaseResult = purchasesValidation.payment.safeParse({
      body: { amount: 12.5, method: "cash" },
      query: {},
      params,
    });

    expect(salesResult.success).toBe(true);
    expect(purchaseResult.success).toBe(true);
  });

  it("guards the calculation service even when validation is bypassed", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "USD",
        items: [{ quantity: 1, unitPrice: "10" }],
        discount: { type: "fixed", value: "1e-10000000" },
      }),
    ).toThrow(/supported amount or precision/i);
  });
});
