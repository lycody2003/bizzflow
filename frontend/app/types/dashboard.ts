import type {
  ReportCurrency,
  ReportLowStockItem,
  ReportPaymentMethod,
  ReportRange,
  ReportTopProduct,
  ReportTrendPoint,
} from '~/types/reports'

export type DashboardCurrency = ReportCurrency

export interface DashboardFilters {
  from?: string
  to?: string
  currency?: DashboardCurrency
}

export interface DashboardComparisonMetric {
  previous: number
  changePercent: number | null
}

export interface DashboardSummary {
  netSales: number
  salesOrders: number
  itemsSold: number
  averageOrderValue: number
  grossProfit: number
  marginPercent: number
  refunds: number
  collected: number
  salesOutstanding: number
  purchasesTotal: number
  purchasesOrders: number
  purchasesPaid: number
  purchasesOutstanding: number
  inventoryCostValue: number
  inventoryRetailValue: number
  inventoryUnits: number
  inventoryItemCount: number
  lowStockCount: number
  outOfStockCount: number
}

export interface DashboardActivity {
  id: string
  type: 'sale' | 'purchase'
  reference: string
  party: string
  amount: number
  currency: DashboardCurrency
  occurredAt: string
  href: string
}

export interface DashboardOverview {
  range: ReportRange
  previousRange: {
    from: string
    to: string
  }
  summary: DashboardSummary
  comparison: {
    netSales: DashboardComparisonMetric
    salesOrders: DashboardComparisonMetric
    averageOrderValue: DashboardComparisonMetric
    grossProfit: DashboardComparisonMetric
    purchasesTotal: DashboardComparisonMetric
    marginPoints: number
  }
  trend: ReportTrendPoint[]
  paymentMethods: ReportPaymentMethod[]
  topProducts: ReportTopProduct[]
  lowStock: ReportLowStockItem[]
  recentActivity: DashboardActivity[]
  generatedAt: string
}
