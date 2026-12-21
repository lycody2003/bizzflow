import Decimal from "decimal.js";

import { isSafeMoneyAmount } from "../../shared/helpers/money.helper";

export type SalesCurrency = "USD" | "KHR";

export type DiscountType = "fixed" | "percentage";

export interface SalesDiscountInput {
  type: DiscountType;
  value: string | number;
}

export interface SalesCalculationItemInput {
  quantity: number;
  unitPrice: string | number;
  discount?: SalesDiscountInput;
}

export interface SalesCalculationInput {
  items: SalesCalculationItemInput[];
  currency: SalesCurrency;
  discount?: SalesDiscountInput;
}

export interface SalesCalculationItemResult {
  quantity: number;
  unitPrice: string;
  lineSubtotal: string;
  lineDiscountAmount: string;
  lineTotal: string;
}

export interface SalesCalculationResult {
  currency: SalesCurrency;
  items: SalesCalculationItemResult[];
  subtotal: string;
  discountAmount: string;
  grandTotal: string;
}

class SalesCalculation {
  private getDecimalPlaces(currency: SalesCurrency): number {
    return currency === "USD" ? 2 : 0;
  }

  private round(value: Decimal, currency: SalesCurrency): Decimal {
    return value.toDecimalPlaces(
      this.getDecimalPlaces(currency),
      Decimal.ROUND_HALF_UP,
    );
  }

  private format(value: Decimal, currency: SalesCurrency): string {
    return this.round(value, currency).toFixed(
      this.getDecimalPlaces(currency),
    );
  }

  private parseAmount(
    value: string | number,
    fieldName: string,
  ): Decimal {
    let amount: Decimal;

    try {
      amount = new Decimal(value);
    } catch {
      throw new Error(`${fieldName} must be a valid number.`);
    }

    if (!amount.isFinite() || amount.lt(0)) {
      throw new Error(`${fieldName} must be a non-negative number.`);
    }

    if (!isSafeMoneyAmount(amount)) {
      throw new Error(
        `${fieldName} must not exceed the supported amount or precision.`,
      );
    }

    return amount;
  }

  private calculateDiscount(
    input: SalesDiscountInput | undefined,
    baseAmount: Decimal,
    currency: SalesCurrency,
    fieldName: string,
  ): Decimal {
    if (!input) {
      return new Decimal(0);
    }

    const value = this.parseAmount(input.value, `${fieldName} value`);

    if (input.type === "percentage") {
      if (value.gt(100)) {
        throw new Error(`${fieldName} percentage cannot exceed 100.`);
      }

      return this.round(
        baseAmount.mul(value).div(100),
        currency,
      );
    }

    if (input.type === "fixed") {
      const discount = this.round(value, currency);

      if (discount.gt(baseAmount)) {
        throw new Error(`${fieldName} cannot exceed the applicable amount.`);
      }

      return discount;
    }

    throw new Error(`${fieldName} type is invalid.`);
  }

  calculate(input: SalesCalculationInput): SalesCalculationResult {
    if (!(["USD", "KHR"].includes(input.currency))) {
      throw new Error("Unsupported currency.");
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error("At least one sale item is required.");
    }

    const currency = input.currency;

    const calculatedItems: SalesCalculationItemResult[] = [];
    let subtotal = new Decimal(0);

    for (const item of input.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error("Quantity must be a positive integer.");
      }

      const unitPrice = this.parseAmount(
        item.unitPrice,
        "Unit price",
      );

      const lineSubtotal = this.round(
        unitPrice.mul(item.quantity),
        currency,
      );

      const lineDiscountAmount = this.calculateDiscount(
        item.discount,
        lineSubtotal,
        currency,
        "Line discount",
      );

      const lineTotal = this.round(
        lineSubtotal.sub(lineDiscountAmount),
        currency,
      );

      subtotal = subtotal.add(lineTotal);

      calculatedItems.push({
        quantity: item.quantity,
        unitPrice: this.format(unitPrice, currency),
        lineSubtotal: this.format(lineSubtotal, currency),
        lineDiscountAmount: this.format(
          lineDiscountAmount,
          currency,
        ),
        lineTotal: this.format(lineTotal, currency),
      });
    }

    subtotal = this.round(subtotal, currency);

    const discountAmount = this.calculateDiscount(
      input.discount,
      subtotal,
      currency,
      "Sale discount",
    );

    const grandTotal = this.round(
      subtotal.sub(discountAmount),
      currency,
    );

    return {
      currency,
      items: calculatedItems,
      subtotal: this.format(subtotal, currency),
      discountAmount: this.format(discountAmount, currency),
      grandTotal: this.format(grandTotal, currency),
    };
  }
}

export default new SalesCalculation();
