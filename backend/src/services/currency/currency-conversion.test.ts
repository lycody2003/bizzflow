import { describe, expect, it } from "vitest";
import currencyConversion from "./currency-conversion";

describe("CurrencyConversion", () => {
  const rate = 4100;

  it("converts USD to KHR", () => {
    expect(
      currencyConversion.convert({
        amount: 10,
        from: "USD",
        to: "KHR",
        rate,
      }),
    ).toBe("41000");
  });

  it("converts KHR to USD", () => {
    expect(
      currencyConversion.convert({
        amount: 41000,
        from: "KHR",
        to: "USD",
        rate,
      }),
    ).toBe("10.00");
  });

  it("rounds USD to 2 decimal places", () => {
    expect(
      currencyConversion.convert({
        amount: 1000,
        from: "KHR",
        to: "USD",
        rate: 4101,
      }),
    ).toBe("0.24");
  });

  it("rounds KHR to the nearest integer", () => {
    expect(
      currencyConversion.convert({
        amount: 1.25,
        from: "USD",
        to: "KHR",
        rate: 4100,
      }),
    ).toBe("5125");
  });

  it("supports conversion between the same currency", () => {
    expect(
      currencyConversion.convert({
        amount: 10.567,
        from: "USD",
        to: "USD",
        rate,
      }),
    ).toBe("10.57");
  });

  it("rejects invalid amounts", () => {
    expect(() =>
      currencyConversion.convert({
        amount: "invalid",
        from: "USD",
        to: "KHR",
        rate,
      }),
    ).toThrow("Amount must be a valid number.");
  });

  it("rejects invalid exchange rates", () => {
    expect(() =>
      currencyConversion.convert({
        amount: 10,
        from: "USD",
        to: "KHR",
        rate: 0,
      }),
    ).toThrow("Exchange rate must be a positive number.");
  });

  it("rejects negative exchange rates", () => {
    expect(() =>
      currencyConversion.convert({
        amount: 10,
        from: "USD",
        to: "KHR",
        rate: -1,
      }),
    ).toThrow("Exchange rate must be a positive number.");
  });

  it("supports zero amounts", () => {
    expect(
      currencyConversion.convert({
        amount: 0,
        from: "USD",
        to: "KHR",
        rate,
      }),
    ).toBe("0");
  });

  it("supports negative amounts for refunds and adjustments", () => {
    expect(
      currencyConversion.convert({
        amount: -10,
        from: "USD",
        to: "KHR",
        rate,
      }),
    ).toBe("-41000");
  });

  it("rejects NaN amounts", () => {
    expect(() =>
      currencyConversion.convert({
        amount: NaN,
        from: "USD",
        to: "KHR",
        rate,
      }),
    ).toThrow("Amount must be a valid number.");
  });

  it("rejects Infinity amounts", () => {
    expect(() =>
      currencyConversion.convert({
        amount: Infinity,
        from: "USD",
        to: "KHR",
        rate,
      }),
    ).toThrow("Amount must be a valid number.");
  });

  it("rejects unsupported currency conversions", () => {
    expect(() =>
      currencyConversion.convert({
        amount: 10,
        from: "USD",
        to: "EUR" as never,
        rate,
      }),
    ).toThrow("Unsupported currency conversion.");
  });

  it("rejects unsupported currencies even when both currencies are the same", () => {
    expect(() =>
      currencyConversion.convert({
        amount: 10,
        from: "EUR" as never,
        to: "EUR" as never,
        rate,
      }),
    ).toThrow("Unsupported currency conversion.");
  });
});
