import mongoose from "mongoose";

import Purchase from "@models/purchase.model";
import Sale from "@models/sale.model";
import reportsService, {
  type ReportQuery,
} from "@services/reports/reports.service";

export interface DashboardChangeMetric {
  previous: number;
  changePercent: number | null;
}

export interface DashboardActivity {
  id: string;
  type: "sale" | "purchase";
  reference: string;
  party: string;
  amount: number;
  currency: "USD" | "KHR";
  occurredAt: Date;
  href: string;
}

class DashboardService {
  private addDays(dateKey: string, days: number): string {
    const date = new Date(`${dateKey}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  private getPreviousRange(from: string, to: string) {
    const dayCount =
      Math.floor(
        (Date.parse(`${to}T00:00:00.000Z`) -
          Date.parse(`${from}T00:00:00.000Z`)) /
          86_400_000,
      ) + 1;

    const previousTo = this.addDays(from, -1);
    const previousFrom = this.addDays(previousTo, -(dayCount - 1));

    return { from: previousFrom, to: previousTo };
  }

  private roundPercent(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private percentageChange(
    current: number,
    previous: number,
  ): number | null {
    if (previous === 0) {
      return current === 0 ? 0 : null;
    }

    return this.roundPercent(((current - previous) / previous) * 100);
  }

  private comparisonMetric(
    current: number,
    previous: number,
  ): DashboardChangeMetric {
    return {
      previous,
      changePercent: this.percentageChange(current, previous),
    };
  }

  private async getRecentActivity(
    businessId: string,
    currency: "USD" | "KHR",
    start: Date,
    end: Date,
  ): Promise<DashboardActivity[]> {
    const businessObjectId = new mongoose.Types.ObjectId(businessId);

    const [sales, purchases] = await Promise.all([
      Sale.find({
        businessId: businessObjectId,
        status: "completed",
        currency,
        createdAt: { $gte: start, $lte: end },
      })
        .sort({ completedAt: -1, createdAt: -1 })
        .limit(6)
        .select("invoiceNumber customer grandTotal currency completedAt createdAt")
        .lean(),
      Purchase.find({
        businessId: businessObjectId,
        status: "completed",
        currency,
        createdAt: { $gte: start, $lte: end },
      })
        .sort({ receivedAt: -1, createdAt: -1 })
        .limit(6)
        .select("purchaseNumber supplier grandTotal currency receivedAt createdAt")
        .lean(),
    ]);

    const saleActivities: DashboardActivity[] = (sales as any[]).map((sale) => ({
      id: `sale:${String(sale._id)}`,
      type: "sale",
      reference: sale.invoiceNumber || "Sale",
      party:
        sale.customer?.companyName ||
        sale.customer?.name ||
        sale.customer?.contactPerson ||
        "Walk-in customer",
      amount: Number(sale.grandTotal) || 0,
      currency: sale.currency,
      occurredAt: sale.completedAt ?? sale.createdAt,
      href: `/sales/${String(sale._id)}`,
    }));

    const purchaseActivities: DashboardActivity[] = (purchases as any[]).map(
      (purchase) => ({
        id: `purchase:${String(purchase._id)}`,
        type: "purchase",
        reference: purchase.purchaseNumber || "Purchase",
        party: purchase.supplier?.name?.trim() || "Unspecified supplier",
        amount: Number(purchase.grandTotal) || 0,
        currency: purchase.currency,
        occurredAt: purchase.receivedAt ?? purchase.createdAt,
        href: `/purchases/${String(purchase._id)}`,
      }),
    );

    return [...saleActivities, ...purchaseActivities]
      .sort(
        (a, b) =>
          new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
      )
      .slice(0, 8);
  }

  async getOverview(businessId: string, query: ReportQuery = {}) {
    const current = await reportsService.getReport(businessId, query);
    const previousRange = this.getPreviousRange(
      current.range.from,
      current.range.to,
    );

    const previous = await reportsService.getReport(businessId, {
      ...previousRange,
      currency: current.range.currency,
    });

    const { start, end } = reportsService.getRangeBoundaries(
      current.range.from,
      current.range.to,
      current.range.timezone,
    );

    const recentActivity = await this.getRecentActivity(
      businessId,
      current.range.currency,
      start,
      end,
    );

    const summary = {
      netSales: current.sales.netRevenue,
      salesOrders: current.sales.orders,
      itemsSold: current.sales.itemsSold,
      averageOrderValue: current.sales.averageOrderValue,
      grossProfit: current.sales.estimatedGrossProfit,
      marginPercent: current.sales.estimatedMarginPercent,
      refunds: current.sales.refunds,
      collected: current.sales.collected,
      salesOutstanding: current.sales.outstanding,
      purchasesTotal: current.purchases.total,
      purchasesOrders: current.purchases.orders,
      purchasesPaid: current.purchases.paid,
      purchasesOutstanding: current.purchases.outstanding,
      inventoryCostValue: current.inventory.costValue,
      inventoryRetailValue: current.inventory.retailValue,
      inventoryUnits: current.inventory.units,
      inventoryItemCount: current.inventory.itemCount,
      lowStockCount: current.inventory.lowStockCount,
      outOfStockCount: current.inventory.outOfStockCount,
    };

    return {
      range: current.range,
      previousRange,
      summary,
      comparison: {
        netSales: this.comparisonMetric(
          summary.netSales,
          previous.sales.netRevenue,
        ),
        salesOrders: this.comparisonMetric(
          summary.salesOrders,
          previous.sales.orders,
        ),
        averageOrderValue: this.comparisonMetric(
          summary.averageOrderValue,
          previous.sales.averageOrderValue,
        ),
        grossProfit: this.comparisonMetric(
          summary.grossProfit,
          previous.sales.estimatedGrossProfit,
        ),
        purchasesTotal: this.comparisonMetric(
          summary.purchasesTotal,
          previous.purchases.total,
        ),
        marginPoints: this.roundPercent(
          summary.marginPercent - previous.sales.estimatedMarginPercent,
        ),
      },
      trend: current.trend,
      paymentMethods: current.paymentMethods,
      topProducts: current.topProducts.slice(0, 5),
      lowStock: current.lowStock.slice(0, 5),
      recentActivity,
      generatedAt: current.generatedAt,
    };
  }
}

export default new DashboardService();
