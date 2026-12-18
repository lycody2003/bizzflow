export type SaleStatus = 'draft' | 'completed' | 'cancelled'
export type SalesDiscountType = 'fixed' | 'percentage'
export type SalesCurrency = 'USD' | 'KHR'
export type SalePaymentMethod = 'cash' | 'bank_transfer' | 'other' | 'payway'

export type PayWayPaymentStatus =
  | 'pending'
  | 'succeeded'
  | 'failed'
  | 'expired'
  | 'cancelled'

export type PayWaySaleCompletionStatus =
  | 'pending'
  | 'completed'
  | 'requires_review'

export interface SaleDiscountSnapshot {
  type: SalesDiscountType
  value: string
  amount: string
}

export interface SaleItem {
  productId: string
  variantId?: string | null
  productName: string
  variantName: string | null
  sku: string | null
  quantity: number
  unitPrice: string
  lineSubtotal: string
  discount: SaleDiscountSnapshot | null
  lineTotal: string
}

export interface SaleCustomerSnapshot {
  customerId: string | null
  customerCode: string | null
  customerType: 'individual' | 'business' | null
  name: string | null
  companyName: string | null
  contactPerson: string | null
  phone: string | null
  email: string | null
  address: string | null
}

export interface SalePayment {
  amount: string
  method: SalePaymentMethod
  note: string | null
  paidAt: Date
  paidBy: string | null
  paymentTransactionId?: string | null
}

export interface SaleRefund {
  amount: string
  reason: string
  refundedAt: Date
  refundedBy: string
}

export interface Sale {
  id: string
  businessId: string
  invoiceNumber: string | null
  status: SaleStatus
  customer: SaleCustomerSnapshot | null
  items: SaleItem[]
  currency: SalesCurrency
  subtotal: string
  discount: SaleDiscountSnapshot | null
  discountAmount: string
  grandTotal: string
  notes: string | null
  createdBy: string
  completedBy: string | null
  completedAt: Date | null
  cancelledBy: string | null
  cancelledAt: Date | null
  cancellationReason: string | null
  payments: SalePayment[]
  refundedAmount: string
  refunds: SaleRefund[]
  createdAt: Date
  updatedAt: Date
}

export interface CreateSaleItemInput {
  productId: string
  variantId?: string | null
  quantity: number
  discount?: {
    type: SalesDiscountType
    value: number
  } | null
}

export interface CreateDraftSaleInput {
  customerId?: string | null
  items: CreateSaleItemInput[]
  currency: SalesCurrency
  discount?: {
    type: SalesDiscountType
    value: number
  } | null
  notes?: string | null
}

export type UpdateDraftSaleInput = Partial<CreateDraftSaleInput>

export interface RecordSalePaymentInput {
  amount: number
  method: SalePaymentMethod
  note?: string | null
}

export interface RecordSaleRefundInput {
  amount: number
  reason: string
}

export interface CancelSaleInput {
  reason: string
}

export interface SaleFilters {
  page?: number
  limit?: number
  status?: SaleStatus
  search?: string
}

export interface SalePagination {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface SaleListResult {
  items: Sale[]
  pagination: SalePagination
}

export interface CompleteSaleInput {
  method: 'cash'
  note?: string | null
}

export interface PayWayPayment {
  paymentTransactionId: string
  status: PayWayPaymentStatus
  amount: string
  currency: SalesCurrency
  qrString: string | null
  qrImage: string | null
  abapayDeeplink: string | null
  checkoutQrUrl: string | null
  expiresAt: Date | null
  merchantTransactionId: string | null
}

export interface PayWayPaymentVerificationResult {
  paymentTransactionId: string
  status: PayWayPaymentStatus
  saleCompletionStatus: PayWaySaleCompletionStatus
  providerPaymentStatus?: string
  sale: Sale | null
}
