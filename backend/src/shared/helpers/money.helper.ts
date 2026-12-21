import Decimal from "decimal.js";

export const MAX_MONEY_AMOUNT = new Decimal("1000000000000");
export const MAX_MONEY_DECIMAL_PLACES = 6;

export function isSafeMoneyAmount(value: Decimal): boolean {
  return (
    value.isFinite() &&
    value.gte(0) &&
    value.lte(MAX_MONEY_AMOUNT) &&
    value.decimalPlaces() <= MAX_MONEY_DECIMAL_PLACES
  );
}

/**
 * Rejects exponent notation and values that would make Decimal#toFixed()
 * allocate an unbounded output string.
 */
export function isSafeMoneyInput(value: string | number): boolean {
  if (typeof value === "number") {
    return Number.isFinite(value) && isSafeMoneyAmount(new Decimal(value));
  }

  if (typeof value !== "string") {
    return false;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0 || trimmed.length > 32 || !/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return false;
  }

  try {
    return isSafeMoneyAmount(new Decimal(trimmed));
  } catch {
    return false;
  }
}
