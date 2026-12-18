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

export interface SaleRepository {
  findAll(businessId: string, filters?: SaleFilters): Promise<SaleListResult>;

  findById(id: string, businessId: string): Promise<Sale>;

  downloadInvoicePdf(id: string, businessId: string): Promise<Blob>;

  create(data: CreateDraftSaleInput): Promise<Sale>;

  update(
    id: string,
    businessId: string,
    data: UpdateDraftSaleInput,
  ): Promise<Sale>;

  deleteDraft(id: string, businessId: string): Promise<void>;

  complete(
    id: string,
    businessId: string,
    data: CompleteSaleInput,
  ): Promise<Sale>;

  recordPayment(
    id: string,
    businessId: string,
    data: RecordSalePaymentInput,
  ): Promise<Sale>;

  initiatePaywayPayment(
    id: string,
    businessId: string,
    idempotencyKey: string,
  ): Promise<PayWayPayment>;

  verifyPaywayPayment(
    id: string,
    businessId: string,
    paymentTransactionId: string,
  ): Promise<PayWayPaymentVerificationResult>;

  cancelPaywayPayment(
    id: string,
    businessId: string,
    paymentTransactionId: string,
  ): Promise<PayWayPayment>;

  cancel(id: string, businessId: string, data: CancelSaleInput): Promise<Sale>;

  recordRefund(
    id: string,
    businessId: string,
    data: RecordSaleRefundInput,
  ): Promise<Sale>;
}
