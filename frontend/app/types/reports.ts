export type ReportCurrency = 'USD' | 'KHR'

export interface ReportFilters {
  from?: string
  to?: string
  currency?: ReportCurrency
}

export interface ReportRange {
  from: string
  to: string
  currency: ReportCurrency
  timezone: string
}

export interface ReportSalesSummary {
  grossRevenue: number
  refunds: number
  netRevenue: number
  orders: number
  itemsSold: number
  averageOrderValue: number
  collected: number
  outstanding: number
  estimatedCostOfGoods: number
  estimatedGrossProfit: number
  estimatedMarginPercent: number
}

export interface ReportPurchaseSummary {
  total: number
  orders: number
  units: number
  averageOrderValue: number
  paid: number
  outstanding: number
}

export interface ReportInventorySummary {
  costValue: number
  retailValue: number
  units: number
  itemCount: number
  lowStockCount: number
  outOfStockCount: number
}

export interface ReportTrendPoint {
  date: string
  sales: number
  purchases: number
  salesOrders: number
  salesItems: number
  purchaseOrders: number
  purchaseItems: number
}

export interface ReportTopProduct {
  productId: string
  variantId: string | null
  name: string
  variantName: string | null
  sku: string | null
  quantitySold: number
  revenue: number
}

export interface ReportTopCustomer {
  customerId: string | null
  name: string
  orders: number
  revenue: number
}

export interface ReportPaymentMethod {
  method: string
  amount: number
  count: number
}

export interface ReportTopSupplier {
  supplierName: string
  orders: number
  total: number
  paid: number
}

export interface ReportLowStockItem {
  productId: string
  variantId: string | null
  name: string
  variantName: string | null
  sku: string | null
  quantityOnHand: number
  minimumStock: number
  costPrice: number
  sellingPrice: number
  currency: ReportCurrency
}

export interface ReportResponse {
  range: ReportRange
  sales: ReportSalesSummary
  purchases: ReportPurchaseSummary
  inventory: ReportInventorySummary
  trend: ReportTrendPoint[]
  topProducts: ReportTopProduct[]
  topCustomers: ReportTopCustomer[]
  paymentMethods: ReportPaymentMethod[]
  topSuppliers: ReportTopSupplier[]
  lowStock: ReportLowStockItem[]
  generatedAt: string
}
