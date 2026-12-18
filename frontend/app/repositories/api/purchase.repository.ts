import type { PurchaseRepository } from '~/repositories/contracts/purchase.repository'
import type {
  CancelPurchaseInput,
  CreatePurchaseInput,
  Purchase,
  PurchaseFilters,
  PurchaseListResult,
  RecordPurchasePaymentInput,
  UpdatePurchaseInput,
} from '~/types/purchases'

interface BackendPurchase {
  _id: string
  businessId: string
  purchaseNumber: string | null
  status: Purchase['status']
  supplier: Purchase['supplier']
  supplierInvoiceNumber: string | null
  items: Purchase['items']
  currency: Purchase['currency']
  subtotal: string
  discount: Purchase['discount']
  discountAmount: string
  grandTotal: string
  notes: string | null
  payments: Array<{
    amount: string
    method: Purchase['payments'][number]['method']
    note: string | null
    paidAt: string
    paidBy: string
  }>
  createdBy: string
  receivedBy: string | null
  receivedAt: string | null
  cancelledBy: string | null
  cancelledAt: string | null
  cancellationReason: string | null
  createdAt: string
  updatedAt: string
}

interface BackendPurchaseListResponse {
  items: BackendPurchase[]
  pagination: PurchaseListResult['pagination']
}

function mapPurchase(data: BackendPurchase): Purchase {
  return {
    ...data,
    id: data._id,
    businessId: String(data.businessId),
    payments: data.payments.map((payment) => ({
      ...payment,
      paidAt: new Date(payment.paidAt),
    })),
    receivedAt: data.receivedAt ? new Date(data.receivedAt) : null,
    cancelledAt: data.cancelledAt ? new Date(data.cancelledAt) : null,
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  }
}

export default function createPurchaseApiRepository(): PurchaseRepository {
  const { request } = useApi()

  async function findAll(
    businessId: string,
    filters: PurchaseFilters = {},
  ): Promise<PurchaseListResult> {
    if (!businessId.trim()) {
      throw new Error('Business ID is required.')
    }

    const response = await request<BackendPurchaseListResponse>('/purchases', {
      method: 'GET',
      query: {
        page: filters.page,
        limit: filters.limit,
        status: filters.status,
        search: filters.search,
      },
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load purchases.')
    }

    const items = response.data.items.map(mapPurchase)

    if (items.some((purchase) => purchase.businessId !== businessId)) {
      throw new Error(
        'Purchases data does not belong to the selected business.',
      )
    }

    return {
      items,
      pagination: response.data.pagination,
    }
  }

  async function findById(
    id: string,
    businessId: string,
  ): Promise<Purchase> {
    if (!id.trim() || !businessId.trim()) {
      throw new Error('Purchase ID and business ID are required.')
    }

    const response = await request<BackendPurchase>(`/purchases/${id}`, {
      method: 'GET',
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load purchase.')
    }

    const purchase = mapPurchase(response.data)

    if (purchase.businessId !== businessId) {
      throw new Error('Purchase does not belong to the selected business.')
    }

    return purchase
  }

  async function create(data: CreatePurchaseInput): Promise<Purchase> {
    const response = await request<BackendPurchase>('/purchases', {
      method: 'POST',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to create purchase draft.',
      )
    }

    return mapPurchase(response.data)
  }

  async function update(
    id: string,
    businessId: string,
    data: UpdatePurchaseInput,
  ): Promise<Purchase> {
    await findById(id, businessId)

    const response = await request<BackendPurchase>(`/purchases/${id}`, {
      method: 'PATCH',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to update draft purchase.',
      )
    }

    const purchase = mapPurchase(response.data)

    if (purchase.businessId !== businessId) {
      throw new Error('Purchase does not belong to the selected business.')
    }

    return purchase
  }

  async function deleteDraft(id: string, businessId: string): Promise<void> {
    await findById(id, businessId)

    const response = await request<null>(`/purchases/${id}`, {
      method: 'DELETE',
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success) {
      throw new Error(response.message || 'Unable to delete draft purchase.')
    }
  }

  async function complete(
    id: string,
    businessId: string,
  ): Promise<Purchase> {
    await findById(id, businessId)

    const response = await request<BackendPurchase>(
      `/purchases/${id}/complete`,
      {
        method: 'POST',
        body: {},
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to receive purchase.')
    }

    const purchase = mapPurchase(response.data)

    if (purchase.businessId !== businessId) {
      throw new Error('Purchase does not belong to the selected business.')
    }

    return purchase
  }

  async function cancel(
    id: string,
    businessId: string,
    data: CancelPurchaseInput,
  ): Promise<Purchase> {
    await findById(id, businessId)

    const response = await request<BackendPurchase>(
      `/purchases/${id}/cancel`,
      {
        method: 'POST',
        body: data,
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to cancel purchase.')
    }

    const purchase = mapPurchase(response.data)

    if (purchase.businessId !== businessId) {
      throw new Error('Purchase does not belong to the selected business.')
    }

    return purchase
  }

  async function recordPayment(
    id: string,
    businessId: string,
    data: RecordPurchasePaymentInput,
  ): Promise<Purchase> {
    await findById(id, businessId)

    const response = await request<BackendPurchase>(
      `/purchases/${id}/payments`,
      {
        method: 'POST',
        body: data,
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to record purchase payment.')
    }

    const purchase = mapPurchase(response.data)

    if (purchase.businessId !== businessId) {
      throw new Error('Purchase does not belong to the selected business.')
    }

    return purchase
  }

  return {
    findAll,
    findById,
    create,
    update,
    deleteDraft,
    complete,
    cancel,
    recordPayment,
  }
}
