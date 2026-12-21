import Decimal from "decimal.js";

import { isSafeMoneyAmount } from "../../shared/helpers/money.helper";

export type PurchaseCurrency = "USD" | "KHR";

export type PurchaseDiscountType = "fixed" | "percentage";

export interface PurchaseDiscountInput {
  type: PurchaseDiscountType;
  value: string | number;
}

export interface PurchaseCalculationItemInput {
  quantity: number;
  unitCost: string | number;
}

export interface PurchaseCalculationInput {
  items: PurchaseCalculationItemInput[];
  currency: PurchaseCurrency;
  discount?: PurchaseDiscountInput;
}

export interface PurchaseCalculationItemResult {
  quantity: number;
  unitCost: string;
  lineSubtotal: string;
  lineTotal: string;
}

export interface PurchaseCalculationResult {
  currency: PurchaseCurrency;
  items: PurchaseCalculationItemResult[];
  subtotal: string;
  discountAmount: string;
  grandTotal: string;
}

class PurchaseCalculation {
  private getDecimalPlaces(currency: PurchaseCurrency): number {
    return currency === "USD" ? 2 : 0;
  }

  private round(value: Decimal, currency: PurchaseCurrency): Decimal {
    return value.toDecimalPlaces(
      this.getDecimalPlaces(currency),
      Decimal.ROUND_HALF_UP,
    );
  }

  private format(value: Decimal, currency: PurchaseCurrency): string {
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
    input: PurchaseDiscountInput | undefined,
    baseAmount: Decimal,
    currency: PurchaseCurrency,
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

      return this.round(baseAmount.mul(value).div(100), currency);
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

  calculate(input: PurchaseCalculationInput): PurchaseCalculationResult {
    if (!(["USD", "KHR"].includes(input.currency))) {
      throw new Error("Unsupported currency.");
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new Error("At least one purchase item is required.");
    }

    const currency = input.currency;
    const calculatedItems: PurchaseCalculationItemResult[] = [];
    let subtotal = new Decimal(0);

    for (const item of input.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error("Quantity must be a positive integer.");
      }

      const unitCost = this.parseAmount(item.unitCost, "Unit cost");
      const lineSubtotal = this.round(unitCost.mul(item.quantity), currency);

      subtotal = subtotal.add(lineSubtotal);

      calculatedItems.push({
        quantity: item.quantity,
        unitCost: this.format(unitCost, currency),
        lineSubtotal: this.format(lineSubtotal, currency),
        lineTotal: this.format(lineSubtotal, currency),
      });
    }

    subtotal = this.round(subtotal, currency);

    const discountAmount = this.calculateDiscount(
      input.discount,
      subtotal,
      currency,
      "Purchase discount",
    );

    const grandTotal = this.round(subtotal.sub(discountAmount), currency);

    return {
      currency,
      items: calculatedItems,
      subtotal: this.format(subtotal, currency),
      discountAmount: this.format(discountAmount, currency),
      grandTotal: this.format(grandTotal, currency),
    };
  }
}

export default new PurchaseCalculation();
