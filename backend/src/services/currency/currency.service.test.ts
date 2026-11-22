import { afterEach, describe, expect, it, vi } from "vitest";
import currencyService from "./currency.service";

describe("CurrencyService.convertAmount", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("converts USD to KHR using the effective rate", async () => {
    const effectiveAt = new Date("2026-11-20T10:00:00.000Z");

    const rateSpy = vi
      .spyOn(currencyService, "getCurrentExchangeRate")
      .mockResolvedValue({
        rate: "4100" as never,
        effectiveAt,
      } as never);

    const result = await currencyService.convertAmount("business-1", {
      amount: 10,
      from: "USD",
      to: "KHR",
    });

    expect(rateSpy).toHaveBeenCalledOnce();
    expect(result).toEqual({
      amount: "10",
      from: "USD",
      to: "KHR",
      convertedAmount: "41000",
      exchangeRate: "4100",
      rateEffectiveAt: effectiveAt,
    });
  });

  it("converts KHR to USD using the canonical rate", async () => {
    const effectiveAt = new Date("2026-11-20T10:00:00.000Z");

    vi.spyOn(currencyService, "getCurrentExchangeRate").mockResolvedValue({
      rate: "4100" as never,
      effectiveAt,
    } as never);

    const result = await currencyService.convertAmount("business-1", {
      amount: 41000,
      from: "KHR",
      to: "USD",
    });

    expect(result.convertedAmount).toBe("10.00");
    expect(result.exchangeRate).toBe("4100");
    expect(result.rateEffectiveAt).toBe(effectiveAt);
  });

  it("does not query exchange rates for same-currency conversion", async () => {
    const rateSpy = vi.spyOn(currencyService, "getCurrentExchangeRate");

    const result = await currencyService.convertAmount("business-1", {
      amount: 10.567,
      from: "USD",
      to: "USD",
    });

    expect(rateSpy).not.toHaveBeenCalled();
    expect(result).toEqual({
      amount: "10.567",
      from: "USD",
      to: "USD",
      convertedAmount: "10.57",
      exchangeRate: null,
      rateEffectiveAt: null,
    });
  });


  it("rejects unsupported currencies before querying exchange rates", async () => {
    const rateSpy = vi.spyOn(currencyService, "getCurrentExchangeRate");

    await expect(
      currencyService.convertAmount("business-1", {
        amount: 10,
        from: "EUR" as never,
        to: "KHR",
      }),
    ).rejects.toThrow("Unsupported currency conversion.");

    expect(rateSpy).not.toHaveBeenCalled();
  });

  it("rejects unsupported same currencies before conversion", async () => {
    const rateSpy = vi.spyOn(currencyService, "getCurrentExchangeRate");

    await expect(
      currencyService.convertAmount("business-1", {
        amount: 10,
        from: "EUR" as never,
        to: "EUR" as never,
      }),
    ).rejects.toThrow("Unsupported currency conversion.");

    expect(rateSpy).not.toHaveBeenCalled();
  });

  it("propagates errors when no effective rate is available", async () => {
    vi.spyOn(currencyService, "getCurrentExchangeRate").mockRejectedValue(
      new Error("No effective exchange rate."),
    );

    await expect(
      currencyService.convertAmount("business-1", {
        amount: 10,
        from: "USD",
        to: "KHR",
      }),
    ).rejects.toThrow("No effective exchange rate.");
  });
});
