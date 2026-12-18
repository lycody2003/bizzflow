import mongoose from "mongoose";

import Sale from "@models/sale.model";
import Purchase from "@models/purchase.model";
import Product from "@models/product.model";
import ProductVariant from "@models/product-variant.model";
import InventoryBalance from "@models/inventory-balance.model";
import currencyService from "@services/currency/currency.service";
import AppError from "@shared-errors/app.error";

export type ReportCurrency = "USD" | "KHR";

export interface ReportQuery {
  from?: string;
  to?: string;
  currency?: ReportCurrency;
}

const DEFAULT_TIMEZONE = "Asia/Phnom_Penh";
const MAX_REPORT_DAYS = 366;

class ReportsService {
  private roundMoney(value: number, currency: ReportCurrency): number {
    const factor = currency === "USD" ? 100 : 1;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  private roundPercent(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private getDateKey(date: Date, timeZone: string): string {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);

    const values: Record<string, string> = {};

    for (const part of parts) {
      if (part.type !== "literal") values[part.type] = part.value;
    }

    return `${values.year}-${values.month}-${values.day}`;
  }

  private isValidDateKey(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }

  private addDays(dateKey: string, days: number): string {
    const date = new Date(`${dateKey}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  private buildDateKeys(from: string, to: string): string[] {
    const keys: string[] = [];
    const cursor = new Date(`${from}T00:00:00.000Z`);
    const end = new Date(`${to}T00:00:00.000Z`);

    while (cursor <= end) {
      keys.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    return keys;
  }

  private getTimeZoneOffsetMs(date: Date, timeZone: string): number {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);

    const values: Record<string, string> = {};

    for (const part of parts) {
      if (part.type !== "literal") values[part.type] = part.value;
    }

    const asUtc = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour) % 24,
      Number(values.minute),
      Number(values.second),
    );

    return asUtc - date.getTime();
  }

  private getStartOfDay(dateKey: string, timeZone: string): Date {
    const utcMidnight = Date.parse(`${dateKey}T00:00:00.000Z`);
    let timestamp = utcMidnight - this.getTimeZoneOffsetMs(
      new Date(utcMidnight),
      timeZone,
    );

    // Refine once for time zones whose offset changes at the boundary.
    timestamp = utcMidnight - this.getTimeZoneOffsetMs(
      new Date(timestamp),
      timeZone,
    );

    return new Date(timestamp);
  }

  private getTimezone(settingsTimezone?: string | null): string {
    if (!settingsTimezone) return DEFAULT_TIMEZONE;

    try {
      new Intl.DateTimeFormat("en-US", { timeZone: settingsTimezone });
      return settingsTimezone;
    } catch {
      return DEFAULT_TIMEZONE;
    }
  }

  /**
   * Convert date keys in the business timezone into an inclusive UTC range.
   * Dashboard activity queries reuse the exact same boundaries as reports.
   */
  getRangeBoundaries(from: string, to: string, timezone: string) {
    return {
      start: this.getStartOfDay(from, timezone),
      end: new Date(
        this.getStartOfDay(this.addDays(to, 1), timezone).getTime() - 1,
      ),
    };
  }

  async getReport(businessId: string, query: ReportQuery) {
    const currency: ReportCurrency = query.currency ?? "USD";

    let timezone = DEFAULT_TIMEZONE;

    try {
      const settings = await currencyService.getSettings(businessId);
      timezone = this.getTimezone(settings.timezone);
    } catch {
      timezone = DEFAULT_TIMEZONE;
    }

    const today = this.getDateKey(new Date(), timezone);
    const to = query.to ?? today;
    const from = query.from ?? this.addDays(to, -29);

    if (!this.isValidDateKey(from) || !this.isValidDateKey(to)) {
      throw new AppError("Report dates must be valid YYYY-MM-DD values.", 400);
    }

    if (from > to) {
      throw new AppError("Report start date cannot be after the end date.", 400);
    }

    const dayCount =
      Math.floor(
        (Date.parse(`${to}T00:00:00.000Z`) -
          Date.parse(`${from}T00:00:00.000Z`)) /
          86_400_000,
      ) + 1;

    if (dayCount > MAX_REPORT_DAYS) {
      throw new AppError(
        `Report date range cannot exceed ${MAX_REPORT_DAYS} days.`,
        400,
      );
    }

    const dateKeys = this.buildDateKeys(from, to);
    const start = this.getStartOfDay(from, timezone);
    const end = new Date(
      this.getStartOfDay(this.addDays(to, 1), timezone).getTime() - 1,
    );
    const businessObjectId = new mongoose.Types.ObjectId(businessId);

    const [salesDocs, purchaseDocs, products, variants, balances] =
      await Promise.all([
        Sale.find({
          businessId: businessObjectId,
          status: "completed",
          currency,
          createdAt: { $gte: start, $lte: end },
        }).lean(),
        Purchase.find({
          businessId: businessObjectId,
          status: "completed",
          currency,
          createdAt: { $gte: start, $lte: end },
        }).lean(),
        Product.find({ businessId: businessObjectId })
          .select(
            "name type status currency costPrice sellingPrice minimumStock sku",
          )
          .lean(),
        ProductVariant.find({ businessId: businessObjectId })
          .select(
            "productId sku attributes currency costPrice sellingPrice minimumStock status",
          )
          .lean(),
        InventoryBalance.find({ businessId: businessObjectId }).lean(),
      ]);

    let usdToKhr: number | null = null;

    try {
      const rate = await currencyService.getCurrentExchangeRate(businessId);
      const parsedRate = Number(rate.rate.toString());

      if (Number.isFinite(parsedRate) && parsedRate > 0) {
        usdToKhr = parsedRate;
      }
    } catch {
      usdToKhr = null;
    }

    const productMap = new Map(
      products.map((product: any) => [String(product._id), product]),
    );
    const variantMap = new Map(
      variants.map((variant: any) => [String(variant._id), variant]),
    );

    const costInReportCurrency = (
      amount: number,
      sourceCurrency: ReportCurrency,
    ): number => {
      if (sourceCurrency === currency) return amount;

      if (!usdToKhr) return 0;

      if (sourceCurrency === "USD" && currency === "KHR") {
        return amount * usdToKhr;
      }

      if (sourceCurrency === "KHR" && currency === "USD") {
        return amount / usdToKhr;
      }

      return amount;
    };

    let grossRevenue = 0;
    let refunds = 0;
    let itemsSold = 0;
    let collected = 0;
    let estimatedCostOfGoods = 0;

    const topProductMap = new Map<
      string,
      {
        productId: string;
        variantId: string | null;
        name: string;
        variantName: string | null;
        sku: string | null;
        quantitySold: number;
        revenue: number;
      }
    >();
    const customerMap = new Map<
      string,
      {
        customerId: string | null;
        name: string;
        orders: number;
        revenue: number;
      }
    >();
    const paymentMethodMap = new Map<
      string,
      { method: string; amount: number; count: number }
    >();
    const salesDayMap = new Map<
      string,
      { sales: number; orders: number; items: number }
    >();
    const purchaseDayMap = new Map<
      string,
      { purchases: number; orders: number; items: number }
    >();

    for (const sale of salesDocs as any[]) {
      const total = Number(sale.grandTotal) || 0;
      const refunded = Number(sale.refundedAmount) || 0;

      grossRevenue += total;
      refunds += refunded;

      const dateKey = this.getDateKey(new Date(sale.createdAt), timezone);
      const day = salesDayMap.get(dateKey) ?? {
        sales: 0,
        orders: 0,
        items: 0,
      };
      day.sales += total;
      day.orders += 1;
      salesDayMap.set(dateKey, day);

      for (const item of sale.items ?? []) {
        const quantity = Number(item.quantity) || 0;
        itemsSold += quantity;
        day.items += quantity;

        const product = productMap.get(String(item.productId));
        const variant = item.variantId
          ? variantMap.get(String(item.variantId))
          : null;

        const sourceCurrency = (
          variant?.currency ?? product?.currency ?? currency
        ) as ReportCurrency;
        const unitCost = costInReportCurrency(
          Number(
          variant?.costPrice ?? product?.costPrice ?? 0,
          ),
          sourceCurrency,
        );

        estimatedCostOfGoods += unitCost * quantity;

        const productKey = `${String(item.productId)}:${item.variantId ? String(item.variantId) : "standard"}`;
        const productRow = topProductMap.get(productKey) ?? {
          productId: String(item.productId),
          variantId: item.variantId ? String(item.variantId) : null,
          name: item.productName,
          variantName: item.variantName ?? null,
          sku: item.sku ?? null,
          quantitySold: 0,
          revenue: 0,
        };

        productRow.quantitySold += quantity;
        productRow.revenue += Number(item.lineTotal) || 0;
        topProductMap.set(productKey, productRow);
      }

      for (const payment of sale.payments ?? []) {
        const amount = Number(payment.amount) || 0;
        collected += amount;

        const method = String(payment.method || "other");
        const methodRow = paymentMethodMap.get(method) ?? {
          method,
          amount: 0,
          count: 0,
        };

        methodRow.amount += amount;
        methodRow.count += 1;
        paymentMethodMap.set(method, methodRow);
      }

      const customerId = sale.customer?.customerId
        ? String(sale.customer.customerId)
        : null;
      const customerKey = customerId ?? "walk-in";
      const customerName = customerId
        ? sale.customer?.companyName ||
          sale.customer?.name ||
          sale.customer?.contactPerson ||
          "Customer"
        : "Walk-in customer";

      const customerRow = customerMap.get(customerKey) ?? {
        customerId,
        name: customerName,
        orders: 0,
        revenue: 0,
      };

      customerRow.orders += 1;
      customerRow.revenue += total;
      customerMap.set(customerKey, customerRow);
    }

    let purchaseTotal = 0;
    let purchaseUnits = 0;
    let purchasePaid = 0;
    const supplierMap = new Map<
      string,
      { supplierName: string; orders: number; total: number; paid: number }
    >();

    for (const purchase of purchaseDocs as any[]) {
      const total = Number(purchase.grandTotal) || 0;
      purchaseTotal += total;

      const dateKey = this.getDateKey(new Date(purchase.createdAt), timezone);
      const day = purchaseDayMap.get(dateKey) ?? {
        purchases: 0,
        orders: 0,
        items: 0,
      };
      day.purchases += total;
      day.orders += 1;
      purchaseDayMap.set(dateKey, day);

      for (const item of purchase.items ?? []) {
        const quantity = Number(item.quantity) || 0;
        purchaseUnits += quantity;
        day.items += quantity;
      }

      let paid = 0;

      for (const payment of purchase.payments ?? []) {
        paid += Number(payment.amount) || 0;
      }

      purchasePaid += paid;

      const supplierName =
        purchase.supplier?.name?.trim() || "Unspecified supplier";
      const supplierKey = supplierName.toLowerCase();
      const supplierRow = supplierMap.get(supplierKey) ?? {
        supplierName,
        orders: 0,
        total: 0,
        paid: 0,
      };

      supplierRow.orders += 1;
      supplierRow.total += total;
      supplierRow.paid += paid;
      supplierMap.set(supplierKey, supplierRow);
    }

    let inventoryCostValue = 0;
    let inventoryRetailValue = 0;
    let inventoryUnits = 0;
    let inventoryItemCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    const lowStockItems: Array<{
      productId: string;
      variantId: string | null;
      name: string;
      variantName: string | null;
      sku: string | null;
      quantityOnHand: number;
      minimumStock: number;
      costPrice: number;
      sellingPrice: number;
      currency: ReportCurrency;
    }> = [];

    for (const balance of balances as any[]) {
      const product = productMap.get(String(balance.productId));

      if (!product || product.status !== "active") continue;

      const variant = balance.variantId
        ? variantMap.get(String(balance.variantId))
        : null;

      if (balance.variantId) {
        if (!variant || variant.status !== "active") continue;
      } else if (product.type !== "standard") {
        continue;
      }

      const itemCurrency: ReportCurrency = variant
        ? variant.currency
        : product.currency;

      if (itemCurrency !== currency) continue;

      const quantityOnHand = Number(balance.quantityOnHand) || 0;
      const costPrice = Number(
        variant ? variant.costPrice : product.costPrice,
      ) || 0;
      const sellingPrice = Number(
        variant ? variant.sellingPrice : product.sellingPrice,
      ) || 0;
      const minimumStock = Number(
        variant ? variant.minimumStock : product.minimumStock,
      ) || 0;

      inventoryCostValue += costPrice * quantityOnHand;
      inventoryRetailValue += sellingPrice * quantityOnHand;
      inventoryUnits += quantityOnHand;
      inventoryItemCount += 1;

      if (quantityOnHand <= minimumStock) lowStockCount += 1;
      if (quantityOnHand === 0) outOfStockCount += 1;

      if (quantityOnHand <= minimumStock) {
        const variantName = variant
          ? variant.attributes
              ?.map(
                (attribute: { name: string; value: string }) =>
                  `${attribute.name}: ${attribute.value}`,
              )
              .join(", ")
          : null;

        lowStockItems.push({
          productId: String(product._id),
          variantId: variant ? String(variant._id) : null,
          name: product.name,
          variantName: variantName || null,
          sku: variant ? variant.sku : product.sku,
          quantityOnHand,
          minimumStock,
          costPrice,
          sellingPrice,
          currency: itemCurrency,
        });
      }
    }

    lowStockItems.sort(
      (a, b) =>
        a.quantityOnHand - b.quantityOnHand ||
        a.name.localeCompare(b.name),
    );

    const netRevenue = grossRevenue - refunds;
    const orders = salesDocs.length;

    const trend = dateKeys.map((date) => ({
      date,
      sales: this.roundMoney(salesDayMap.get(date)?.sales ?? 0, currency),
      purchases: this.roundMoney(
        purchaseDayMap.get(date)?.purchases ?? 0,
        currency,
      ),
      salesOrders: salesDayMap.get(date)?.orders ?? 0,
      salesItems: salesDayMap.get(date)?.items ?? 0,
      purchaseOrders: purchaseDayMap.get(date)?.orders ?? 0,
      purchaseItems: purchaseDayMap.get(date)?.items ?? 0,
    }));

    return {
      range: {
        from,
        to,
        currency,
        timezone,
      },
      sales: {
        grossRevenue: this.roundMoney(grossRevenue, currency),
        refunds: this.roundMoney(refunds, currency),
        netRevenue: this.roundMoney(netRevenue, currency),
        orders,
        itemsSold,
        averageOrderValue:
          orders > 0
            ? this.roundMoney(netRevenue / orders, currency)
            : 0,
        collected: this.roundMoney(collected, currency),
        outstanding: this.roundMoney(
          Math.max(netRevenue - collected, 0),
          currency,
        ),
        estimatedCostOfGoods: this.roundMoney(
          estimatedCostOfGoods,
          currency,
        ),
        estimatedGrossProfit: this.roundMoney(
          netRevenue - estimatedCostOfGoods,
          currency,
        ),
        estimatedMarginPercent:
          netRevenue > 0
            ? this.roundPercent(
                ((netRevenue - estimatedCostOfGoods) / netRevenue) * 100,
              )
            : 0,
      },
      purchases: {
        total: this.roundMoney(purchaseTotal, currency),
        orders: purchaseDocs.length,
        units: purchaseUnits,
        averageOrderValue:
          purchaseDocs.length > 0
            ? this.roundMoney(purchaseTotal / purchaseDocs.length, currency)
            : 0,
        paid: this.roundMoney(purchasePaid, currency),
        outstanding: this.roundMoney(
          Math.max(purchaseTotal - purchasePaid, 0),
          currency,
        ),
      },
      inventory: {
        costValue: this.roundMoney(inventoryCostValue, currency),
        retailValue: this.roundMoney(inventoryRetailValue, currency),
        units: inventoryUnits,
        itemCount: inventoryItemCount,
        lowStockCount,
        outOfStockCount,
      },
      trend,
      topProducts: Array.from(topProductMap.values())
        .map((product) => ({
          ...product,
          revenue: this.roundMoney(product.revenue, currency),
        }))
        .sort((a, b) => b.revenue - a.revenue || b.quantitySold - a.quantitySold)
        .slice(0, 8),
      topCustomers: Array.from(customerMap.values())
        .map((customer) => ({
          ...customer,
          revenue: this.roundMoney(customer.revenue, currency),
        }))
        .sort((a, b) => b.revenue - a.revenue || b.orders - a.orders)
        .slice(0, 8),
      paymentMethods: Array.from(paymentMethodMap.values())
        .map((method) => ({
          ...method,
          amount: this.roundMoney(method.amount, currency),
        }))
        .sort((a, b) => b.amount - a.amount),
      topSuppliers: Array.from(supplierMap.values())
        .map((supplier) => ({
          ...supplier,
          total: this.roundMoney(supplier.total, currency),
          paid: this.roundMoney(supplier.paid, currency),
        }))
        .sort((a, b) => b.total - a.total || b.orders - a.orders)
        .slice(0, 8),
      lowStock: lowStockItems.slice(0, 10),
      generatedAt: new Date(),
    };
  }
}

export default new ReportsService();
