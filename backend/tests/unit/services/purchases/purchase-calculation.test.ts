import { describe, expect, it } from "vitest";

import purchaseCalculation from "../../../../src/services/purchases/purchase-calculation";

describe("purchaseCalculation", () => {
  it("calculates item totals, subtotal and a fixed discount", () => {
    const result = purchaseCalculation.calculate({
      currency: "USD",
      items: [
        { quantity: 5, unitCost: "4.50" },
        { quantity: 2, unitCost: "10" },
      ],
      discount: { type: "fixed", value: "2.50" },
    });

    expect(result.items).toEqual([
      {
        quantity: 5,
        unitCost: "4.50",
        lineSubtotal: "22.50",
        lineTotal: "22.50",
      },
      {
        quantity: 2,
        unitCost: "10.00",
        lineSubtotal: "20.00",
        lineTotal: "20.00",
      },
    ]);
    expect(result.subtotal).toBe("42.50");
    expect(result.discountAmount).toBe("2.50");
    expect(result.grandTotal).toBe("40.00");
  });

  it("calculates a percentage discount and rounds to currency precision", () => {
    const result = purchaseCalculation.calculate({
      currency: "USD",
      items: [{ quantity: 3, unitCost: "3.33" }],
      discount: { type: "percentage", value: 10 },
    });

    expect(result.subtotal).toBe("9.99");
    expect(result.discountAmount).toBe("1.00");
    expect(result.grandTotal).toBe("8.99");
  });

  it("keeps KHR totals as whole numbers", () => {
    const result = purchaseCalculation.calculate({
      currency: "KHR",
      items: [{ quantity: 3, unitCost: "12000" }],
    });

    expect(result.subtotal).toBe("36000");
    expect(result.grandTotal).toBe("36000");
  });

  it("rejects an empty item list", () => {
    expect(() =>
      purchaseCalculation.calculate({ currency: "USD", items: [] }),
    ).toThrow("At least one purchase item is required.");
  });

  it("rejects a non-positive quantity", () => {
    expect(() =>
      purchaseCalculation.calculate({
        currency: "USD",
        items: [{ quantity: 0, unitCost: "2" }],
      }),
    ).toThrow("Quantity must be a positive integer.");
  });

  it("rejects a negative unit cost", () => {
    expect(() =>
      purchaseCalculation.calculate({
        currency: "USD",
        items: [{ quantity: 1, unitCost: "-1" }],
      }),
    ).toThrow("Unit cost must be a non-negative number.");
  });

  it("rejects a discount larger than the subtotal", () => {
    expect(() =>
      purchaseCalculation.calculate({
        currency: "USD",
        items: [{ quantity: 1, unitCost: "5" }],
        discount: { type: "fixed", value: "6" },
      }),
    ).toThrow("Purchase discount cannot exceed the applicable amount.");
  });
});
