import type {
  CancelPurchaseInput,
  CreatePurchaseInput,
  Purchase,
  PurchaseFilters,
  PurchaseListResult,
  RecordPurchasePaymentInput,
  UpdatePurchaseInput,
} from '~/types/purchases'

export interface PurchaseRepository {
  findAll(
    businessId: string,
    filters?: PurchaseFilters,
  ): Promise<PurchaseListResult>

  findById(id: string, businessId: string): Promise<Purchase>

  create(data: CreatePurchaseInput): Promise<Purchase>

  update(
    id: string,
    businessId: string,
    data: UpdatePurchaseInput,
  ): Promise<Purchase>

  deleteDraft(id: string, businessId: string): Promise<void>

  complete(id: string, businessId: string): Promise<Purchase>

  cancel(
    id: string,
    businessId: string,
    data: CancelPurchaseInput,
  ): Promise<Purchase>

  recordPayment(
    id: string,
    businessId: string,
    data: RecordPurchasePaymentInput,
  ): Promise<Purchase>
}
