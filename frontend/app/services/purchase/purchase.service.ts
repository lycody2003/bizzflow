import type { PurchaseRepository } from '~/repositories/contracts/purchase.repository'
import type {
  CancelPurchaseInput,
  CreatePurchaseInput,
  Purchase,
  PurchaseFilters,
  PurchaseListResult,
  PurchasePaymentMethod,
  RecordPurchasePaymentInput,
  UpdatePurchaseInput,
} from '~/types/purchases'

export class PurchaseService {
  constructor(private readonly repository: PurchaseRepository) {}

  async getPurchases(
    businessId: string,
    filters: PurchaseFilters = {},
  ): Promise<PurchaseListResult> {
    this.validateBusinessId(businessId)
    this.validateFilters(filters)

    return this.repository.findAll(businessId, filters)
  }

  async getPurchase(id: string, businessId: string): Promise<Purchase> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    return this.repository.findById(id, businessId)
  }

  async createDraftPurchase(data: CreatePurchaseInput): Promise<Purchase> {
    this.validateCreateInput(data)

    return this.repository.create(this.normalizeCreateInput(data))
  }

  async updateDraftPurchase(
    id: string,
    businessId: string,
    data: UpdatePurchaseInput,
  ): Promise<Purchase> {
    this.validateBusinessId(businessId)
    this.validateId(id)
    this.validateUpdateInput(data)

    return this.repository.update(
      id,
      businessId,
      this.normalizeUpdateInput(data),
    )
  }

  async deleteDraftPurchase(id: string, businessId: string): Promise<void> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    await this.repository.deleteDraft(id, businessId)
  }

  async completePurchase(id: string, businessId: string): Promise<Purchase> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    return this.repository.complete(id, businessId)
  }

  async cancelPurchase(
    id: string,
    businessId: string,
    data: CancelPurchaseInput,
  ): Promise<Purchase> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    if (!data.reason?.trim()) {
      throw new Error('Cancellation reason is required.')
    }

    return this.repository.cancel(id, businessId, {
      reason: data.reason.trim(),
    })
  }

  async recordPayment(
    id: string,
    businessId: string,
    data: RecordPurchasePaymentInput,
  ): Promise<Purchase> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    if (!Number.isFinite(data.amount) || data.amount <= 0) {
      throw new Error('Payment amount must be greater than zero.')
    }

    if (!['cash', 'bank_transfer', 'other'].includes(data.method)) {
      throw new Error('Invalid payment method.')
    }

    return this.repository.recordPayment(id, businessId, {
      amount: data.amount,
      method: data.method as PurchasePaymentMethod,
      ...(data.note?.trim() ? { note: data.note.trim() } : {}),
    })
  }

  private validateBusinessId(businessId: string): void {
    if (!businessId?.trim()) {
      throw new Error('Business ID is required.')
    }
  }

  private validateId(id: string): void {
    if (!id?.trim()) {
      throw new Error('Purchase ID is required.')
    }
  }

  private validateFilters(filters: PurchaseFilters): void {
    if (
      filters.page !== undefined &&
      (!Number.isInteger(filters.page) || filters.page < 1)
    ) {
      throw new Error('Page must be at least 1.')
    }

    if (
      filters.limit !== undefined &&
      (!Number.isInteger(filters.limit) ||
        filters.limit < 1 ||
        filters.limit > 100)
    ) {
      throw new Error('Limit must be between 1 and 100.')
    }
  }

  private validateItems(
    items: CreatePurchaseInput['items'],
  ): void {
    for (const item of items) {
      if (!item.productId?.trim()) {
        throw new Error('Product ID is required for each purchase item.')
      }

      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error('Purchase quantity must be a positive integer.')
      }

      const unitCost = Number(item.unitCost)

      if (!Number.isFinite(unitCost) || unitCost < 0) {
        throw new Error('Unit cost must be a non-negative number.')
      }
    }
  }

  private validateDiscount(
    discount: NonNullable<CreatePurchaseInput['discount']>,
  ): void {
    const value = Number(discount.value)

    if (!Number.isFinite(value) || value < 0) {
      throw new Error('Discount value must be a non-negative number.')
    }

    if (discount.type === 'percentage' && value > 100) {
      throw new Error('Percentage discount cannot exceed 100.')
    }
  }

  private validateCreateInput(data: CreatePurchaseInput): void {
    if (!data || !Array.isArray(data.items) || data.items.length === 0) {
      throw new Error('At least one purchase item is required.')
    }

    if (!['USD', 'KHR'].includes(data.currency)) {
      throw new Error('Invalid purchase currency.')
    }

    this.validateItems(data.items)

    if (data.discount) {
      this.validateDiscount(data.discount)
    }
  }

  private validateUpdateInput(data: UpdatePurchaseInput): void {
    if (!data || Object.keys(data).length === 0) {
      throw new Error('At least one field is required for update.')
    }

    if (data.items !== undefined) {
      if (!Array.isArray(data.items) || data.items.length === 0) {
        throw new Error('At least one purchase item is required.')
      }

      this.validateItems(data.items)
    }

    if (
      data.currency !== undefined &&
      !['USD', 'KHR'].includes(data.currency)
    ) {
      throw new Error('Invalid purchase currency.')
    }

    if (data.discount !== undefined && data.discount !== null) {
      this.validateDiscount(data.discount)
    }
  }

  private normalizeSupplier(
    supplier: CreatePurchaseInput['supplier'],
  ) {
    if (!supplier) return null

    const result = {
      name: supplier.name?.trim() || null,
      phone: supplier.phone?.trim() || null,
      email: supplier.email?.trim() || null,
      address: supplier.address?.trim() || null,
    }

    if (
      !result.name &&
      !result.phone &&
      !result.email &&
      !result.address
    ) {
      return null
    }

    return result
  }

  private normalizeCreateInput(
    data: CreatePurchaseInput,
  ): CreatePurchaseInput {
    return {
      ...data,
      supplier: this.normalizeSupplier(data.supplier),
      supplierInvoiceNumber: data.supplierInvoiceNumber?.trim() || null,
      items: data.items.map((item) => ({
        ...item,
        productId: item.productId.trim(),
        variantId: item.variantId?.trim() || null,
      })),
      notes: data.notes?.trim() || null,
    }
  }

  private normalizeUpdateInput(
    data: UpdatePurchaseInput,
  ): UpdatePurchaseInput {
    return {
      ...(data.supplier !== undefined
        ? { supplier: this.normalizeSupplier(data.supplier) }
        : {}),
      ...(data.supplierInvoiceNumber !== undefined
        ? {
            supplierInvoiceNumber:
              data.supplierInvoiceNumber?.trim() || null,
          }
        : {}),
      ...(data.items !== undefined
        ? {
            items: data.items.map((item) => ({
              ...item,
              productId: item.productId.trim(),
              variantId: item.variantId?.trim() || null,
            })),
          }
        : {}),
      ...(data.currency !== undefined ? { currency: data.currency } : {}),
      ...(data.discount !== undefined ? { discount: data.discount } : {}),
      ...(data.notes !== undefined
        ? { notes: data.notes?.trim() || null }
        : {}),
    }
  }
}
