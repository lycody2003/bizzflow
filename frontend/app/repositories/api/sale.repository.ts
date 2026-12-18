import type { SaleRepository } from "~/repositories/contracts/sale.repository";
import type {
  CancelSaleInput,
  CompleteSaleInput,
  CreateDraftSaleInput,
  PayWayPayment,
  PayWayPaymentVerificationResult,
  RecordSalePaymentInput,
  RecordSaleRefundInput,
  SaleFilters,
  UpdateDraftSaleInput,
} from "~/types/sales";

import type { Sale, SaleListResult } from "~/types/sales";

interface BackendSale {
  _id: string;
  businessId: string;
  invoiceNumber: string | null;
  status: Sale["status"];
  customer: Sale["customer"];
  items: Sale["items"];
  currency: Sale["currency"];
  subtotal: string;
  discount: Sale["discount"];
  discountAmount: string;
  grandTotal: string;
  notes: string | null;
  createdBy: string;
  completedBy: string | null;
  completedAt: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  payments: Array<{
    amount: string;
    method: Sale["payments"][number]["method"];
    note: string | null;
    paidAt: string;
    paidBy: string | null;
    paymentTransactionId?: string | null;
  }>;
  refundedAmount: string;
  refunds: Array<{
    amount: string;
    reason: string;
    refundedAt: string;
    refundedBy: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

interface BackendSaleListResponse {
  items: BackendSale[];
  pagination: SaleListResult["pagination"];
}

interface BackendPayWayPayment {
  paymentTransactionId: string;
  status: PayWayPayment["status"];
  amount: string;
  currency: Sale["currency"];
  qrString: string | null;
  qrImage: string | null;
  abapayDeeplink: string | null;
  checkoutQrUrl: string | null;
  expiresAt: string | null;
  merchantTransactionId: string | null;
}

interface BackendPayWayVerification {
  paymentTransactionId: string;
  status: PayWayPayment["status"];
  saleCompletionStatus: PayWayPaymentVerificationResult["saleCompletionStatus"];
  providerPaymentStatus?: string;
  sale: BackendSale | null;
}

function mapPayWayPayment(data: BackendPayWayPayment): PayWayPayment {
  return {
    ...data,
    expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
  };
}

function mapSale(data: BackendSale): Sale {
  return {
    ...data,
    id: data._id,
    businessId: String(data.businessId),
    completedAt: data.completedAt ? new Date(data.completedAt) : null,
    cancelledAt: data.cancelledAt ? new Date(data.cancelledAt) : null,
    payments: data.payments.map((payment) => ({
      ...payment,
      paidAt: new Date(payment.paidAt),
    })),
    refunds: data.refunds.map((refund) => ({
      ...refund,
      refundedAt: new Date(refund.refundedAt),
    })),
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  };
}

export default function createSaleApiRepository(): SaleRepository {
  const { request, requestBlob } = useApi();

  async function findAll(
    businessId: string,
    filters: SaleFilters = {},
  ): Promise<SaleListResult> {
    if (!businessId.trim()) {
      throw new Error("Business ID is required.");
    }

    const response = await request<BackendSaleListResponse>("/sales", {
      method: "GET",
      query: {
        page: filters.page,
        limit: filters.limit,
        status: filters.status,
        search: filters.search,
      },
      requiresAuth: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to load sales.");
    }

    const items = response.data.items.map(mapSale);

    if (items.some((sale) => sale.businessId !== businessId)) {
      throw new Error("Sales data does not belong to the selected business.");
    }

    return {
      items,
      pagination: response.data.pagination,
    };
  }

  async function findById(id: string, businessId: string): Promise<Sale> {
    if (!id.trim() || !businessId.trim()) {
      throw new Error("Sale ID and business ID are required.");
    }

    const response = await request<BackendSale>(`/sales/${id}`, {
      method: "GET",
      requiresAuth: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to load sale.");
    }

    const sale = mapSale(response.data);

    if (sale.businessId !== businessId) {
      throw new Error("Sale does not belong to the selected business.");
    }

    return sale;
  }

  async function downloadInvoicePdf(
    id: string,
    businessId: string,
  ): Promise<Blob> {
    if (!id.trim() || !businessId.trim()) {
      throw new Error("Sale ID and business ID are required.");
    }

    // Verify the sale belongs to the currently selected business first.
    const sale = await findById(id, businessId);

    if (sale.status !== "completed") {
      throw new Error("Only completed sales can download an invoice.");
    }

    return requestBlob(`/sales/${encodeURIComponent(id)}/invoice.pdf`, {
      requiresAuth: true,
    });
  }

  async function create(data: CreateDraftSaleInput): Promise<Sale> {
    const response = await request<BackendSale>("/sales", {
      method: "POST",
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to create draft sale.");
    }

    return mapSale(response.data);
  }

  async function update(
    id: string,
    businessId: string,
    data: UpdateDraftSaleInput,
  ): Promise<Sale> {
    await findById(id, businessId);

    const response = await request<BackendSale>(`/sales/${id}`, {
      method: "PATCH",
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to update draft sale.");
    }

    const sale = mapSale(response.data);

    if (sale.businessId !== businessId) {
      throw new Error("Sale does not belong to the selected business.");
    }

    return sale;
  }

  async function deleteDraft(id: string, businessId: string): Promise<void> {
    await findById(id, businessId);

    const response = await request<BackendSale>(`/sales/${id}`, {
      method: "DELETE",
      requiresAuth: true,
      requiresCsrf: true,
    });

    if (!response.success) {
      throw new Error(response.message || "Unable to delete draft sale.");
    }
  }

  async function complete(
    id: string,
    businessId: string,
    data: CompleteSaleInput,
  ): Promise<Sale> {
    await findById(id, businessId);

    const response = await request<BackendSale>(`/sales/${id}/complete`, {
      method: "POST",
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to complete sale.");
    }

    const sale = mapSale(response.data);

    if (sale.businessId !== businessId) {
      throw new Error("Sale does not belong to the selected business.");
    }

    return sale;
  }

  async function recordPayment(
    id: string,
    businessId: string,
    data: RecordSalePaymentInput,
  ): Promise<Sale> {
    await findById(id, businessId);

    const response = await request<BackendSale>(`/sales/${id}/payments`, {
      method: "POST",
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to record payment.");
    }

    const sale = mapSale(response.data);

    if (sale.businessId !== businessId) {
      throw new Error("Sale does not belong to the selected business.");
    }

    return sale;
  }

  async function initiatePaywayPayment(
    id: string,
    businessId: string,
    idempotencyKey: string,
  ): Promise<PayWayPayment> {
    await findById(id, businessId);

    const response = await request<BackendPayWayPayment>(
      `/sales/${id}/payments/payway`,
      {
        method: "POST",
        body: { idempotencyKey },
        requiresAuth: true,
        requiresCsrf: true,
      },
    );

    if (!response.success || !response.data) {
      throw new Error(
        response.message || "Unable to start the PayWay payment.",
      );
    }

    return mapPayWayPayment(response.data);
  }

  async function verifyPaywayPayment(
    id: string,
    businessId: string,
    paymentTransactionId: string,
  ): Promise<PayWayPaymentVerificationResult> {
    const response = await request<BackendPayWayVerification>(
      `/sales/${id}/payments/payway/verify`,
      {
        method: "POST",
        body: { paymentTransactionId },
        requiresAuth: true,
        requiresCsrf: true,
      },
    );

    if (!response.success || !response.data) {
      throw new Error(
        response.message || "Unable to verify the PayWay payment.",
      );
    }

    const sale = response.data.sale
      ? mapSale(response.data.sale)
      : null;

    if (sale && sale.businessId !== businessId) {
      throw new Error("Sale does not belong to the selected business.");
    }

    return {
      ...response.data,
      sale,
    };
  }

  async function cancelPaywayPayment(
    id: string,
    businessId: string,
    paymentTransactionId: string,
  ): Promise<PayWayPayment> {
    await findById(id, businessId);

    const response = await request<BackendPayWayPayment>(
      `/sales/${id}/payments/payway/cancel`,
      {
        method: "POST",
        body: { paymentTransactionId },
        requiresAuth: true,
        requiresCsrf: true,
      },
    );

    if (!response.success || !response.data) {
      throw new Error(
        response.message || "Unable to cancel the PayWay payment.",
      );
    }

    return mapPayWayPayment(response.data);
  }

  async function cancel(
    id: string,
    businessId: string,
    data: CancelSaleInput,
  ): Promise<Sale> {
    await findById(id, businessId);

    const response = await request<BackendSale>(`/sales/${id}/cancel`, {
      method: "POST",
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to cancel sale.");
    }

    const sale = mapSale(response.data);

    if (sale.businessId !== businessId) {
      throw new Error("Sale does not belong to the selected business.");
    }

    return sale;
  }

  async function recordRefund(
    id: string,
    businessId: string,
    data: RecordSaleRefundInput,
  ): Promise<Sale> {
    await findById(id, businessId);

    const response = await request<BackendSale>(`/sales/${id}/refunds`, {
      method: "POST",
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    });

    if (!response.success || !response.data) {
      throw new Error(response.message || "Unable to record refund.");
    }

    const sale = mapSale(response.data);

    if (sale.businessId !== businessId) {
      throw new Error("Sale does not belong to the selected business.");
    }

    return sale;
  }

  return {
    findAll,
    findById,
    downloadInvoicePdf,
    create,
    update,
    deleteDraft,
    complete,
    recordPayment,
    initiatePaywayPayment,
    verifyPaywayPayment,
    cancelPaywayPayment,
    cancel,
    recordRefund,
  };
}
