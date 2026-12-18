export type PurchaseStatus = 'draft' | 'completed' | 'cancelled'
export type PurchaseCurrency = 'USD' | 'KHR'
export type PurchaseDiscountType = 'fixed' | 'percentage'
export type PurchasePaymentMethod = 'cash' | 'bank_transfer' | 'other'

export interface PurchaseSupplier {
  name: string | null
  phone: string | null
  email: string | null
  address: string | null
}

export interface PurchaseDiscountSnapshot {
  type: PurchaseDiscountType
  value: string
  amount: string
}

export interface PurchaseItem {
  productId: string
  variantId?: string | null
  productName: string
  variantName: string | null
  sku: string | null
  quantity: number
  unitCost: string
  lineSubtotal: string
  lineTotal: string
}

export interface PurchasePayment {
  amount: string
  method: PurchasePaymentMethod
  note: string | null
  paidAt: Date
  paidBy: string
}

export interface Purchase {
  id: string
  businessId: string
  purchaseNumber: string | null
  status: PurchaseStatus
  supplier: PurchaseSupplier | null
  supplierInvoiceNumber: string | null
  items: PurchaseItem[]
  currency: PurchaseCurrency
  subtotal: string
  discount: PurchaseDiscountSnapshot | null
  discountAmount: string
  grandTotal: string
  notes: string | null
  payments: PurchasePayment[]
  createdBy: string
  receivedBy: string | null
  receivedAt: Date | null
  cancelledBy: string | null
  cancelledAt: Date | null
  cancellationReason: string | null
  createdAt: Date
  updatedAt: Date
}

export interface CreatePurchaseItemInput {
  productId: string
  variantId?: string | null
  quantity: number
  unitCost: number | string
}

export interface CreatePurchaseSupplierInput {
  name?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
}

export interface CreatePurchaseInput {
  supplier?: CreatePurchaseSupplierInput | null
  supplierInvoiceNumber?: string | null
  items: CreatePurchaseItemInput[]
  currency: PurchaseCurrency
  discount?: {
    type: PurchaseDiscountType
    value: number | string
  } | null
  notes?: string | null
}

export type UpdatePurchaseInput = Partial<CreatePurchaseInput>

export interface RecordPurchasePaymentInput {
  amount: number
  method: PurchasePaymentMethod
  note?: string | null
}

export interface CancelPurchaseInput {
  reason: string
}

export interface PurchaseFilters {
  page?: number
  limit?: number
  status?: PurchaseStatus
  search?: string
}

export interface PurchaseListResult {
  items: Purchase[]
  pagination: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}
