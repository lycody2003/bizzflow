import Decimal from "decimal.js";

export type CurrencyCode = "USD" | "KHR";

export interface CurrencyConversionInput {
  amount: string | number;
  from: CurrencyCode;
  to: CurrencyCode;
  rate: string | number;
}

class CurrencyConversion {
  convert(input: CurrencyConversionInput): string {
    let amount: Decimal;
    let rate: Decimal;

    try {
      amount = new Decimal(input.amount);
    } catch {
      throw new Error("Amount must be a valid number.");
    }

    try {
      rate = new Decimal(input.rate);
    } catch {
      throw new Error("Exchange rate must be a positive number.");
    }

    if (!amount.isFinite()) {
      throw new Error("Amount must be a valid number.");
    }

    if (!rate.isFinite() || rate.lte(0)) {
      throw new Error("Exchange rate must be a positive number.");
    }

    if (
      !(["USD", "KHR"].includes(input.from) &&
        ["USD", "KHR"].includes(input.to))
    ) {
      throw new Error("Unsupported currency conversion.");
    }

    if (input.from === input.to) {
      return this.round(amount, input.to).toFixed(
        this.getDecimalPlaces(input.to),
      );
    }

    const convertedAmount =
      input.from === "USD"
        ? amount.mul(rate)
        : amount.div(rate);

    return this.round(convertedAmount, input.to).toFixed(
      this.getDecimalPlaces(input.to),
    );
  }

  private round(amount: Decimal, currency: CurrencyCode): Decimal {
    return amount.toDecimalPlaces(
      this.getDecimalPlaces(currency),
      Decimal.ROUND_HALF_UP,
    );
  }

  private getDecimalPlaces(currency: CurrencyCode): number {
    return currency === "USD" ? 2 : 0;
  }
}

export default new CurrencyConversion();
