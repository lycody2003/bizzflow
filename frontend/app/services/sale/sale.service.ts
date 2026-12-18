import type { SaleRepository } from "~/repositories/contracts/sale.repository";
import type {
  CancelSaleInput,
  CompleteSaleInput,
  CreateDraftSaleInput,
  PayWayPayment,
  PayWayPaymentVerificationResult,
  RecordSalePaymentInput,
  RecordSaleRefundInput,
  Sale,
  SaleFilters,
  SaleListResult,
  UpdateDraftSaleInput,
} from "~/types/sales";

export class SaleService {
  constructor(private readonly repository: SaleRepository) {}

  async getSales(
    businessId: string,
    filters: SaleFilters = {},
  ): Promise<SaleListResult> {
    this.validateBusinessId(businessId);
    this.validateFilters(filters);

    return this.repository.findAll(businessId, filters);
  }

  async getSale(id: string, businessId: string): Promise<Sale> {
    this.validateBusinessId(businessId);
    this.validateId(id);

    return this.repository.findById(id, businessId);
  }

  async downloadInvoicePdf(id: string, businessId: string): Promise<Blob> {
    this.validateBusinessId(businessId);
    this.validateId(id);

    return this.repository.downloadInvoicePdf(id, businessId);
  }

  async createDraftSale(data: CreateDraftSaleInput): Promise<Sale> {
    this.validateCreateInput(data);

    return this.repository.create(this.normalizeCreateInput(data));
  }

  async updateDraftSale(
    id: string,
    businessId: string,
    data: UpdateDraftSaleInput,
  ): Promise<Sale> {
    this.validateBusinessId(businessId);
    this.validateId(id);
    this.validateUpdateInput(data);

    return this.repository.update(
      id,
      businessId,
      this.normalizeUpdateInput(data),
    );
  }

  async deleteDraftSale(id: string, businessId: string): Promise<void> {
    this.validateBusinessId(businessId);
    this.validateId(id);

    await this.repository.deleteDraft(id, businessId);
  }

  async completeSale(
    id: string,
    businessId: string,
    data: CompleteSaleInput,
  ): Promise<Sale> {
    this.validateBusinessId(businessId);
    this.validateId(id);
    this.validateCompleteInput(data);

    return this.repository.complete(id, businessId, {
      method: data.method,
      ...(data.note?.trim() ? { note: data.note.trim() } : {}),
    });
  }

  async recordPayment(
    id: string,
    businessId: string,
    data: RecordSalePaymentInput,
  ): Promise<Sale> {
    this.validateBusinessId(businessId);
    this.validateId(id);
    this.validatePaymentInput(data);

    return this.repository.recordPayment(
      id,
      businessId,
      this.normalizePaymentInput(data),
    );
  }

  async initiatePaywayPayment(
    id: string,
    businessId: string,
    idempotencyKey: string,
  ): Promise<PayWayPayment> {
    this.validateBusinessId(businessId);
    this.validateId(id);

    const key = idempotencyKey?.trim();

    if (!key || key.length > 128) {
      throw new Error("A valid payment idempotency key is required.");
    }

    return this.repository.initiatePaywayPayment(id, businessId, key);
  }

  async verifyPaywayPayment(
    id: string,
    businessId: string,
    paymentTransactionId: string,
  ): Promise<PayWayPaymentVerificationResult> {
    this.validateBusinessId(businessId);
    this.validateId(id);
    this.validatePaymentTransactionId(paymentTransactionId);

    return this.repository.verifyPaywayPayment(
      id,
      businessId,
      paymentTransactionId,
    );
  }

  async cancelPaywayPayment(
    id: string,
    businessId: string,
    paymentTransactionId: string,
  ): Promise<PayWayPayment> {
    this.validateBusinessId(businessId);
    this.validateId(id);
    this.validatePaymentTransactionId(paymentTransactionId);

    return this.repository.cancelPaywayPayment(
      id,
      businessId,
      paymentTransactionId,
    );
  }

  async cancelSale(
    id: string,
    businessId: string,
    data: CancelSaleInput,
  ): Promise<Sale> {
    this.validateBusinessId(businessId);
    this.validateId(id);
    this.validateCancellationInput(data);

    return this.repository.cancel(id, businessId, {
      reason: data.reason.trim(),
    });
  }

  async recordRefund(
    id: string,
    businessId: string,
    data: RecordSaleRefundInput,
  ): Promise<Sale> {
    this.validateBusinessId(businessId);
    this.validateId(id);
    this.validateRefundInput(data);

    return this.repository.recordRefund(id, businessId, {
      amount: data.amount,
      reason: data.reason.trim(),
    });
  }

  private validateBusinessId(businessId: string): void {
    if (!businessId?.trim()) {
      throw new Error("Business ID is required.");
    }
  }

  private validateId(id: string): void {
    if (!id?.trim()) {
      throw new Error("Sale ID is required.");
    }
  }

  private validatePaymentTransactionId(id: string): void {
    if (!id?.trim()) {
      throw new Error("PayWay payment transaction ID is required.");
    }
  }

  private validateCreateInput(data: CreateDraftSaleInput): void {
    if (!data || !Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("At least one sale item is required.");
    }

    if (!["USD", "KHR"].includes(data.currency)) {
      throw new Error("Invalid sales currency.");
    }

    this.validateItems(data.items);

    if (data.discount) {
      this.validateDiscount(data.discount);
    }
  }

  private validateUpdateInput(data: UpdateDraftSaleInput): void {
    if (!data || Object.keys(data).length === 0) {
      throw new Error("At least one field is required for update.");
    }

    if (data.items !== undefined) {
      if (!Array.isArray(data.items) || data.items.length === 0) {
        throw new Error("At least one sale item is required.");
      }

      this.validateItems(data.items);
    }

    if (
      data.currency !== undefined &&
      !["USD", "KHR"].includes(data.currency)
    ) {
      throw new Error("Invalid sales currency.");
    }

    if (data.discount !== undefined && data.discount !== null) {
      this.validateDiscount(data.discount);
    }
  }

  private validateItems(items: CreateDraftSaleInput["items"]): void {
    for (const item of items) {
      if (!item.productId?.trim()) {
        throw new Error("Product ID is required for each sale item.");
      }

      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error("Sale item quantity must be a positive integer.");
      }

      if (item.discount) {
        this.validateDiscount(item.discount);
      }
    }
  }

  private validateDiscount(discount: {
    type: "fixed" | "percentage";
    value: number;
  }): void {
    if (!Number.isFinite(discount.value) || discount.value < 0) {
      throw new Error("Discount value must be a non-negative number.");
    }

    if (discount.type === "percentage" && discount.value > 100) {
      throw new Error("Percentage discount cannot exceed 100.");
    }
  }

  private validatePaymentInput(data: RecordSalePaymentInput): void {
    if (!Number.isFinite(data.amount) || data.amount <= 0) {
      throw new Error("Payment amount must be greater than zero.");
    }

    if (!["cash", "bank_transfer", "other"].includes(data.method)) {
      throw new Error("Invalid payment method.");
    }
  }

  private validateRefundInput(data: RecordSaleRefundInput): void {
    if (!Number.isFinite(data.amount) || data.amount <= 0) {
      throw new Error("Refund amount must be greater than zero.");
    }

    if (!data.reason?.trim()) {
      throw new Error("Refund reason is required.");
    }
  }

  private validateCancellationInput(data: CancelSaleInput): void {
    if (!data.reason?.trim()) {
      throw new Error("Cancellation reason is required.");
    }
  }

  private validateFilters(filters: SaleFilters): void {
    if (
      filters.page !== undefined &&
      (!Number.isInteger(filters.page) || filters.page < 1)
    ) {
      throw new Error("Page must be at least 1.");
    }

    if (
      filters.limit !== undefined &&
      (!Number.isInteger(filters.limit) ||
        filters.limit < 1 ||
        filters.limit > 100)
    ) {
      throw new Error("Limit must be between 1 and 100.");
    }
  }

  private normalizeCreateInput(
    data: CreateDraftSaleInput,
  ): CreateDraftSaleInput {
    return {
      ...data,
      customerId: data.customerId?.trim() || null,
      items: data.items.map((item) => ({
        ...item,
        productId: item.productId.trim(),
        variantId: item.variantId?.trim() || null,
      })),
      notes: data.notes?.trim() || null,
    };
  }

  private normalizeUpdateInput(
    data: UpdateDraftSaleInput,
  ): UpdateDraftSaleInput {
    return {
      ...(data.customerId !== undefined
        ? { customerId: data.customerId?.trim() || null }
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
    };
  }

  private normalizePaymentInput(
    data: RecordSalePaymentInput,
  ): RecordSalePaymentInput {
    return {
      amount: data.amount,
      method: data.method,
      ...(data.note?.trim() ? { note: data.note.trim() } : {}),
    };
  }

  private validateCompleteInput(data: CompleteSaleInput): void {
    if (!data || data.method !== "cash") {
      throw new Error("Invalid checkout payment method.");
    }
  }
}
