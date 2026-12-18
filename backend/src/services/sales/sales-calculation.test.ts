import { describe, expect, it } from "vitest";
import salesCalculation from "./sales-calculation";

describe("SalesCalculation", () => {
  it("calculates items without discounts", () => {
    const result = salesCalculation.calculate({
      currency: "USD",
      items: [
        { quantity: 2, unitPrice: "10" },
        { quantity: 1, unitPrice: "20" },
      ],
    });

    expect(result).toEqual({
      currency: "USD",
      items: [
        {
          quantity: 2,
          unitPrice: "10.00",
          lineSubtotal: "20.00",
          lineDiscountAmount: "0.00",
          lineTotal: "20.00",
        },
        {
          quantity: 1,
          unitPrice: "20.00",
          lineSubtotal: "20.00",
          lineDiscountAmount: "0.00",
          lineTotal: "20.00",
        },
      ],
      subtotal: "40.00",
      discountAmount: "0.00",
      grandTotal: "40.00",
    });
  });

  it("calculates percentage line discounts", () => {
    const result = salesCalculation.calculate({
      currency: "USD",
      items: [
        {
          quantity: 2,
          unitPrice: 10,
          discount: {
            type: "percentage",
            value: 10,
          },
        },
      ],
    });

    expect(result.items[0]).toEqual({
      quantity: 2,
      unitPrice: "10.00",
      lineSubtotal: "20.00",
      lineDiscountAmount: "2.00",
      lineTotal: "18.00",
    });

    expect(result.grandTotal).toBe("18.00");
  });

  it("calculates fixed line discounts", () => {
    const result = salesCalculation.calculate({
      currency: "USD",
      items: [
        {
          quantity: 1,
          unitPrice: 20,
          discount: {
            type: "fixed",
            value: 5,
          },
        },
      ],
    });

    expect(result.items[0].lineDiscountAmount).toBe("5.00");
    expect(result.items[0].lineTotal).toBe("15.00");
  });

  it("calculates sale-level percentage discounts", () => {
    const result = salesCalculation.calculate({
      currency: "USD",
      items: [
        { quantity: 2, unitPrice: 10 },
        { quantity: 1, unitPrice: 20 },
      ],
      discount: {
        type: "percentage",
        value: 10,
      },
    });

    expect(result.subtotal).toBe("40.00");
    expect(result.discountAmount).toBe("4.00");
    expect(result.grandTotal).toBe("36.00");
  });

  it("calculates sale-level fixed discounts", () => {
    const result = salesCalculation.calculate({
      currency: "USD",
      items: [{ quantity: 1, unitPrice: 100 }],
      discount: {
        type: "fixed",
        value: 15,
      },
    });

    expect(result.subtotal).toBe("100.00");
    expect(result.discountAmount).toBe("15.00");
    expect(result.grandTotal).toBe("85.00");
  });

  it("applies line discounts before sale discounts", () => {
    const result = salesCalculation.calculate({
      currency: "USD",
      items: [
        {
          quantity: 2,
          unitPrice: 10,
          discount: {
            type: "percentage",
            value: 10,
          },
        },
        { quantity: 1, unitPrice: 20 },
      ],
      discount: {
        type: "percentage",
        value: 10,
      },
    });

    expect(result.subtotal).toBe("38.00");
    expect(result.discountAmount).toBe("3.80");
    expect(result.grandTotal).toBe("34.20");
  });

  it("rounds USD using ROUND_HALF_UP", () => {
    const result = salesCalculation.calculate({
      currency: "USD",
      items: [{ quantity: 1, unitPrice: "1.005" }],
    });

    expect(result.items[0].lineSubtotal).toBe("1.01");
    expect(result.grandTotal).toBe("1.01");
  });

  it("rounds KHR to integer amounts", () => {
    const result = salesCalculation.calculate({
      currency: "KHR",
      items: [
        { quantity: 1, unitPrice: "1000.4" },
        { quantity: 1, unitPrice: "1000.5" },
      ],
    });

    expect(result.items[0].lineSubtotal).toBe("1000");
    expect(result.items[1].lineSubtotal).toBe("1001");
    expect(result.subtotal).toBe("2001");
    expect(result.grandTotal).toBe("2001");
  });

  it("rejects percentage discounts above 100", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "USD",
        items: [
          {
            quantity: 1,
            unitPrice: 100,
            discount: {
              type: "percentage",
              value: 101,
            },
          },
        ],
      }),
    ).toThrow("Line discount percentage cannot exceed 100.");
  });

  it("rejects fixed discounts greater than the line amount", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "USD",
        items: [
          {
            quantity: 1,
            unitPrice: 10,
            discount: {
              type: "fixed",
              value: 11,
            },
          },
        ],
      }),
    ).toThrow("Line discount cannot exceed the applicable amount.");
  });

  it("rejects sale discounts greater than subtotal", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "USD",
        items: [{ quantity: 1, unitPrice: 10 }],
        discount: {
          type: "fixed",
          value: 11,
        },
      }),
    ).toThrow("Sale discount cannot exceed the applicable amount.");
  });

  it("rejects invalid quantity", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "USD",
        items: [{ quantity: 0, unitPrice: 10 }],
      }),
    ).toThrow("Quantity must be a positive integer.");
  });

  it("rejects negative unit prices", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "USD",
        items: [{ quantity: 1, unitPrice: -10 }],
      }),
    ).toThrow("Unit price must be a non-negative number.");
  });

  it("rejects empty items", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "USD",
        items: [],
      }),
    ).toThrow("At least one sale item is required.");
  });

  it("rejects invalid currencies", () => {
    expect(() =>
      salesCalculation.calculate({
        currency: "EUR" as never,
        items: [{ quantity: 1, unitPrice: 10 }],
      }),
    ).toThrow("Unsupported currency.");
  });

  it("does not mutate the input", () => {
    const input = {
      currency: "USD" as const,
      items: [
        {
          quantity: 2,
          unitPrice: 10,
          discount: {
            type: "percentage" as const,
            value: 10,
          },
        },
      ],
    };

    const original = structuredClone(input);

    salesCalculation.calculate(input);

    expect(input).toEqual(original);
  });
});
