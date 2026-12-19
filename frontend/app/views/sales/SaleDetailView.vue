<script setup lang="ts">
import SaleInvoice from '../../components/sales/SaleInvoice.vue'
import CustomerForm from '@components/customers/CustomerForm.vue'
import PayWayCheckoutModal from '@components/sales/PayWayCheckoutModal.vue'
import PaymentSuccessModal from '@components/sales/PaymentSuccessModal.vue'
import useBusinessPaymentConfigService from '@services/business/business-payment-config.service'
import usePermissions from '@composables/usePermissions'
import type {
  Customer,
  CreateCustomerInput,
  UpdateCustomerInput,
} from '@app-types/customer'
import { computed, onMounted, ref, watch } from 'vue'
import type {
  Sale,
  SaleStatus,
  SalePaymentMethod,
} from '~/types/sales'

const props = defineProps<{
  saleId: string
}>()

const { $saleService, $customerService } = useNuxtApp()
const { business, loadBusiness } = useBusiness()
const paymentConfigService = useBusinessPaymentConfigService()
const { can } = usePermissions()

const sale = ref<Sale | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const actionLoading = ref(false)
const actionError = ref('')
const actionSuccess = ref('')
const invoiceDownloading = ref(false)
const invoiceDownloadError = ref('')

const showCompleteConfirmation = ref(false)
const showPaymentForm = ref(false)
const showPayWayModal = ref(false)
const showSuccessModal = ref(false)
const paywayAvailable = ref(false)
const successPaymentMethod = ref<'cash' | 'payway'>('cash')

// Assign customer to an existing draft sale
const showAssignCustomer = ref(false)
const showCreateCustomerForm = ref(false)
const customers = ref<Customer[]>([])
const customerSearch = ref('')
const customerLoading = ref(false)
const customerSaving = ref(false)
const customerAssigning = ref(false)
const customerError = ref('')
const customerCreateError = ref('')

const canAssignCustomer = computed(() =>
  sale.value?.status === 'draft' && !sale.value.customer,
)

let customerRequestId = 0

const paymentAmount = ref('')
const paymentMethod = ref<SalePaymentMethod>('cash')
const paymentNote = ref('')

const canRecordPayment = computed(() =>
  sale.value?.status === 'completed' && outstanding.value > 0,
)

let requestId = 0

const businessId = computed(() => business.value?.id ?? '')
const canUpdateSales = computed(() => can('sales.update'))

const customerName = computed(() => {
  const customer = sale.value?.customer

  return customer?.companyName
    || customer?.name
    || customer?.contactPerson
    || 'Walk-in customer'
})

const customerInitial = computed(() =>
  customerName.value.charAt(0).toUpperCase(),
)

const totalPaid = computed(() =>
  sale.value?.payments.reduce(
    (total, payment) => total + Number(payment.amount),
    0,
  ) ?? 0,
)

const totalRefunded = computed(() =>
  sale.value?.refunds.reduce(
    (total, refund) => total + Number(refund.amount),
    0,
  ) ?? 0,
)

const outstanding = computed(() => {
  if (!sale.value) return 0

  return Math.max(Number(sale.value.grandTotal) - totalPaid.value, 0)
})

const paymentStatus = computed(() => {
  if (!sale.value) return ''

  if (sale.value.status === 'draft') return 'Not completed'
  if (sale.value.status === 'cancelled') return 'Cancelled'
  if (outstanding.value <= 0) return 'Paid'
  if (totalPaid.value > 0) return 'Partially paid'

  return 'Unpaid'
})

function formatAmount(amount: number | string, currency: Sale['currency']) {
  const value = Number(amount)

  if (!Number.isFinite(value)) return String(amount)

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: currency === 'USD' ? 2 : 0,
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(value)
}

function money(amount: number | string) {
  if (!sale.value) return String(amount)

  return `${formatAmount(amount, sale.value.currency)} ${sale.value.currency}`
}

function formatDate(date: Date | string | null) {
  if (!date) return '—'

  const value = new Date(date)

  if (Number.isNaN(value.getTime())) return '—'

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(value)
}

function statusLabel(status: SaleStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function paymentMethodLabel(method: string) {
  const labels: Record<string, string> = {
    cash: 'Cash',
    payway: 'ABA PayWay / KHQR',
    bank_transfer: 'Bank transfer',
    other: 'Other',
  }

  return labels[method] || method
}

async function loadSale() {
  if (!props.saleId || !businessId.value) return

  const currentRequestId = ++requestId

  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $saleService.getSale(
      props.saleId,
      businessId.value,
    )

    if (currentRequestId !== requestId) return

    sale.value = result
  } catch (error) {
    if (currentRequestId !== requestId) return

    sale.value = null
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Unable to load sale details.'
  } finally {
    if (currentRequestId === requestId) {
      loading.value = false
    }
  }
}

async function loadPaywayAvailability() {
  try {
    const availability = await paymentConfigService.getStatus()
    paywayAvailable.value = availability.available
  } catch {
    paywayAvailable.value = false
  }
}

async function confirmSale() {
  if (
    !sale.value ||
    sale.value.status !== 'draft' ||
    !businessId.value ||
    actionLoading.value
  ) {
    return
  }

  actionLoading.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    const completedSale = await $saleService.completeSale(
      sale.value.id,
      businessId.value,
      { method: 'cash' },
    )

    sale.value = completedSale
    showCompleteConfirmation.value = false
    successPaymentMethod.value = 'cash'
    showSuccessModal.value = true

    actionSuccess.value = 'Sale completed successfully. Inventory has been updated.'
  } catch (error) {
    actionError.value = error instanceof Error
      ? error.message
      : 'Unable to complete sale.'
  } finally {
    actionLoading.value = false
  }
}

function openPayWayPayment() {
  if (
    !sale.value ||
    sale.value.status !== 'draft' ||
    !paywayAvailable.value ||
    actionLoading.value
  ) {
    return
  }

  actionError.value = ''
  actionSuccess.value = ''
  showCompleteConfirmation.value = false
  showPayWayModal.value = true
}

function handlePayWayCompleted(completedSale: Sale) {
  sale.value = completedSale
  showPayWayModal.value = false
  successPaymentMethod.value = 'payway'
  showSuccessModal.value = true
  actionError.value = ''
  actionSuccess.value =
    'ABA PayWay payment verified. Sale completed and inventory updated.'
}

function handlePayWayCancelled() {
  showPayWayModal.value = false
}

function handleSuccessClose() {
  showSuccessModal.value = false
}

function openPaymentForm() {
  if (!canRecordPayment.value) return

  paymentAmount.value = outstanding.value.toFixed(
    sale.value?.currency === 'USD' ? 2 : 0,
  )

  paymentMethod.value = 'cash'
  paymentNote.value = ''
  actionError.value = ''
  actionSuccess.value = ''
  showPaymentForm.value = true
}

async function submitPayment() {
  if (!sale.value || !businessId.value || actionLoading.value) return

  const amount = Number(paymentAmount.value)

  if (!Number.isFinite(amount) || amount <= 0) {
    actionError.value = 'Enter a valid payment amount greater than zero.'
    return
  }

  if (amount > outstanding.value) {
    actionError.value = 'Payment cannot exceed the outstanding balance.'
    return
  }

  actionLoading.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    const updatedSale = await $saleService.recordPayment(
      sale.value.id,
      businessId.value,
      {
        amount,
        method: paymentMethod.value,
        ...(paymentNote.value.trim()
          ? { note: paymentNote.value.trim() }
          : {}),
      },
    )

    sale.value = updatedSale
    showPaymentForm.value = false
    paymentAmount.value = ''
    paymentNote.value = ''

    actionSuccess.value = 'Payment recorded successfully.'
  } catch (error) {
    actionError.value = error instanceof Error
      ? error.message
      : 'Unable to record payment.'
  } finally {
    actionLoading.value = false
  }
}


function openAssignCustomer() {
  if (!canAssignCustomer.value || customerAssigning.value) return

  showAssignCustomer.value = true
  customerSearch.value = ''
  customerError.value = ''
  void loadCustomers()
}

function closeAssignCustomer() {
  if (customerAssigning.value || customerSaving.value) return

  showAssignCustomer.value = false
  showCreateCustomerForm.value = false
  customerError.value = ''
  customerCreateError.value = ''
}

async function loadCustomers() {
  if (!businessId.value) {
    customerError.value = 'Business information is unavailable.'
    return
  }

  const requestId = ++customerRequestId

  customerLoading.value = true
  customerError.value = ''

  try {
    const result = await $customerService.getCustomers(businessId.value, {
      search: customerSearch.value.trim() || undefined,
      status: 'active',
      page: 1,
      limit: 50,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    })

    if (requestId !== customerRequestId) return

    customers.value = result.items
  } catch (error) {
    if (requestId !== customerRequestId) return

    customers.value = []
    customerError.value = error instanceof Error
      ? error.message
      : 'Unable to load customers.'
  } finally {
    if (requestId === customerRequestId) {
      customerLoading.value = false
    }
  }
}

async function assignCustomer(customer: Customer) {
  if (
    !sale.value ||
    !canAssignCustomer.value ||
    !businessId.value ||
    customerAssigning.value
  ) {
    return
  }

  if (customer.businessId !== businessId.value || !customer.isActive) {
    customerError.value = 'This customer is not available for this business.'
    return
  }

  customerAssigning.value = true
  customerError.value = ''

  try {
    const updatedSale = await $saleService.updateDraftSale(
      sale.value.id,
      businessId.value,
      { customerId: customer.id },
    )

    sale.value = updatedSale
    showAssignCustomer.value = false
    showCreateCustomerForm.value = false

    actionError.value = ''
    actionSuccess.value = 'Customer assigned successfully.'
  } catch (error) {
    customerError.value = error instanceof Error
      ? error.message
      : 'Unable to assign customer.'
  } finally {
    customerAssigning.value = false
  }
}

async function handleCreateCustomer(
  payload: CreateCustomerInput | UpdateCustomerInput,
) {
  if (!('customerType' in payload)) {
    customerCreateError.value = 'Invalid customer creation data.'
    return
  }

  if (
    !businessId.value ||
    !canAssignCustomer.value ||
    customerSaving.value
  ) {
    return
  }

  customerSaving.value = true
  customerCreateError.value = ''

  try {
    const customer = await $customerService.createCustomer(payload)

    if (customer.businessId !== businessId.value || !customer.isActive) {
      throw new Error(
        'The created customer is not available for this business.',
      )
    }

    customers.value = [
      customer,
      ...customers.value.filter(item => item.id !== customer.id),
    ]

    customerSearch.value = ''
    showCreateCustomerForm.value = false

    // If assignment fails, the customer remains in the selection list
    // so the user can retry without creating a duplicate.
    await assignCustomer(customer)
  } catch (error) {
    customerCreateError.value = error instanceof Error
      ? error.message
      : 'Unable to create customer.'
  } finally {
    customerSaving.value = false
  }
}

watch(
  [() => props.saleId, businessId],
  () => {
    if (businessId.value) {
      void loadSale()
    }
  },
)

onMounted(async () => {
  await loadBusiness()
  await Promise.all([loadSale(), loadPaywayAvailability()])
})

function printInvoice() {
  if (!sale.value || sale.value.status !== 'completed') {
    return
  }

  window.print()
}

async function downloadInvoicePdf() {
  if (
    !sale.value ||
    sale.value.status !== 'completed' ||
    !businessId.value ||
    invoiceDownloading.value
  ) {
    return
  }

  invoiceDownloading.value = true
  invoiceDownloadError.value = ''

  try {
    const pdf = await $saleService.downloadInvoicePdf(
      sale.value.id,
      businessId.value,
    )

    const blob = new Blob([pdf], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const invoiceNumber = sale.value.invoiceNumber || sale.value.id
    const safeInvoiceNumber = invoiceNumber.replace(/[^a-zA-Z0-9._-]/g, '_')

    link.href = url
    link.download = `invoice-${safeInvoiceNumber}.pdf`
    document.body.appendChild(link)
    link.click()
    link.remove()

    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    invoiceDownloadError.value = error instanceof Error
      ? error.message
      : 'Unable to download invoice PDF.'
  } finally {
    invoiceDownloading.value = false
  }
}

</script>

<template>
  <div class="sale-detail-view">
    <div class="page-heading">
      <div>
        <NuxtLink to="/sales" class="back-link">
          ← Back to Sales
        </NuxtLink>

        <h1>Sale Details</h1>
        <p>View transaction information and payment history.</p>
      </div>

      <div class="heading-actions">
        <button
          v-if="sale?.status === 'completed'"
          type="button"
          class="print-button"
          @click="printInvoice"
        >
          Print Invoice
        </button>

        <button
          v-if="sale?.status === 'completed'"
          type="button"
          class="print-button"
          :disabled="invoiceDownloading"
          @click="downloadInvoicePdf"
        >
          {{ invoiceDownloading ? 'Downloading...' : 'Download PDF' }}
        </button>

        <button type="button" class="refresh-button" :disabled="loading" @click="loadSale">
          {{ loading ? 'Loading...' : 'Refresh' }}
        </button>
      </div>

      <p v-if="invoiceDownloadError" class="action-error" role="alert">
        {{ invoiceDownloadError }}
      </p>
    </div>

    <div v-if="loading && !sale" class="state-card">
      Loading sale details...
    </div>

    <div v-else-if="errorMessage" class="error-card" role="alert">
      <h2>Unable to load sale</h2>
      <p>{{ errorMessage }}</p>

      <button type="button" @click="loadSale">
        Try again
      </button>
    </div>

    <template v-else-if="sale">
      <!-- Sale header -->
      <section class="sale-header card">
        <div class="sale-header-main">
          <div>
            <span class="section-label">Invoice number</span>
            <h2>{{ sale.invoiceNumber || 'Draft sale' }}</h2>
            <p>Created {{ formatDate(sale.createdAt) }}</p>
          </div>

          <div class="status-group">
            <span class="status-badge" :class="`status-${sale.status}`">
              {{ statusLabel(sale.status) }}
            </span>

            <span v-if="sale.status === 'completed'" class="payment-badge" :class="{
              'payment-paid': outstanding === 0,
              'payment-partial': outstanding > 0 && totalPaid > 0,
              'payment-unpaid': totalPaid === 0,
            }">
              {{ paymentStatus }}
            </span>
          </div>
        </div>
      </section>

      <!-- Sale actions -->
      <section class="card sale-actions">
        <p v-if="sale.status === 'draft' && !canUpdateSales" class="view-only-note">
          You have view-only access to this sale.
        </p>

        <div v-if="sale.status === 'draft' && canUpdateSales" class="action-content">
          <div>
            <h3>
              {{
                showCompleteConfirmation
                  ? 'Confirm cash payment'
                  : 'Choose payment method'
              }}
            </h3>
            <p v-if="showCompleteConfirmation">
              Confirm that the customer has paid the full amount in cash.
              Payment will be recorded and inventory deducted when the sale is completed.
            </p>
            <p v-else>
              Complete this sale with cash{{
                paywayAvailable ? ' or an ABA PayWay KHQR payment' : ''
              }}.
            </p>
          </div>

          <div v-if="!showCompleteConfirmation" class="draft-payment-actions">
            <button type="button" class="primary-button" :disabled="actionLoading"
              @click="showCompleteConfirmation = true">
              Confirm Cash Sale
            </button>

            <button v-if="paywayAvailable" type="button" class="secondary-button" :disabled="actionLoading"
              @click="openPayWayPayment">
              ABA PayWay / KHQR
            </button>
          </div>

          <div v-else class="confirmation-actions">
            <span>Confirm full cash payment and complete this sale?</span>

            <button type="button" class="primary-button" :disabled="actionLoading" @click="confirmSale">
              {{ actionLoading ? 'Completing...' : 'Confirm Cash & Complete Sale' }}
            </button>

            <button type="button" class="secondary-button" :disabled="actionLoading"
              @click="showCompleteConfirmation = false">
              Cancel
            </button>
          </div>
        </div>

        <div v-else-if="canRecordPayment" class="action-content">
          <div>
            <h3>
              {{ canUpdateSales ? 'Record customer payment' : 'Payment outstanding' }}
            </h3>
            <p>
              Outstanding balance: <strong>{{ money(outstanding) }}</strong>
            </p>
          </div>

          <button v-if="canUpdateSales && !showPaymentForm" type="button" class="primary-button" @click="openPaymentForm">
            + Record Payment
          </button>
        </div>

        <div v-else-if="sale.status === 'completed'">
          <h3>Payment completed</h3>
          <p>There is no outstanding balance for this sale.</p>
        </div>

        <div v-if="showPaymentForm && canUpdateSales" class="payment-form">
          <h3>Record Payment</h3>

          <form @submit.prevent="submitPayment">
            <div class="form-field">
              <label for="payment-amount">Payment Amount</label>
              <input id="payment-amount" v-model="paymentAmount" type="number" min="0.01" :max="outstanding"
                :step="sale.currency === 'USD' ? '0.01' : '1'" required />
              <small>Maximum: {{ money(outstanding) }}</small>
            </div>

            <div class="form-field">
              <label for="payment-method">Payment Method</label>
              <select id="payment-method" v-model="paymentMethod">
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div class="form-field">
              <label for="payment-note">Note (Optional)</label>
              <textarea id="payment-note" v-model="paymentNote" rows="2"
                placeholder="Enter payment reference or note" />
            </div>

            <div class="form-actions">
              <button type="submit" class="primary-button" :disabled="actionLoading">
                {{ actionLoading ? 'Recording...' : 'Save Payment' }}
              </button>

              <button type="button" class="secondary-button" :disabled="actionLoading" @click="showPaymentForm = false">
                Cancel
              </button>
            </div>
          </form>
        </div>

        <p v-if="actionError" class="action-error" role="alert">
          {{ actionError }}
        </p>

        <p v-if="actionSuccess" class="action-success" role="status">
          {{ actionSuccess }}
        </p>
      </section>

      <!-- Summary -->
      <section class="summary-grid">
        <div class="summary-card">
          <span>Total amount</span>
          <strong>{{ money(sale.grandTotal) }}</strong>
        </div>

        <div class="summary-card">
          <span>Total paid</span>
          <strong>{{ money(totalPaid) }}</strong>
        </div>

        <div class="summary-card">
          <span>Outstanding</span>
          <strong :class="{ 'amount-warning': outstanding > 0 }">
            {{ money(outstanding) }}
          </strong>
        </div>

        <div class="summary-card">
          <span>Total refunded</span>
          <strong>{{ money(totalRefunded) }}</strong>
        </div>
      </section>

      <!-- Customer and transaction information -->
      <section class="information-grid">
        <div class="card information-card">
          <div class="customer-heading">
            <h3>Customer information</h3>

            <button
              v-if="canAssignCustomer && canUpdateSales"
              type="button"
              class="secondary-button"
              :disabled="customerAssigning"
              @click="openAssignCustomer"
            >
              {{ customerAssigning ? 'Assigning...' : '+ Assign Customer' }}
            </button>
          </div>

          <div class="customer-profile">
            <div class="customer-avatar">
              {{ customerInitial }}
            </div>

            <div>
              <strong>{{ customerName }}</strong>
              <span>{{ sale.customer?.customerCode || 'No customer code' }}</span>
            </div>
          </div>

          <div class="detail-row">
            <span>Phone</span>
            <strong>{{ sale.customer?.phone || '—' }}</strong>
          </div>

          <div class="detail-row">
            <span>Email</span>
            <strong>{{ sale.customer?.email || '—' }}</strong>
          </div>

          <div class="detail-row">
            <span>Address</span>
            <strong>{{ sale.customer?.address || '—' }}</strong>
          </div>
        </div>

        <div class="card information-card">
          <h3>Transaction information</h3>

          <div class="detail-row">
            <span>Invoice</span>
            <strong>{{ sale.invoiceNumber || 'Draft' }}</strong>
          </div>

          <div class="detail-row">
            <span>Currency</span>
            <strong>{{ sale.currency }}</strong>
          </div>

          <div class="detail-row">
            <span>Created date</span>
            <strong>{{ formatDate(sale.createdAt) }}</strong>
          </div>

          <div class="detail-row">
            <span>Completed date</span>
            <strong>{{ formatDate(sale.completedAt) }}</strong>
          </div>

          <div class="detail-row">
            <span>Last updated</span>
            <strong>{{ formatDate(sale.updatedAt) }}</strong>
          </div>
        </div>
      </section>

      <!-- Sale items -->
      <section class="card content-card">
        <div class="section-heading">
          <div>
            <h3>Sale items</h3>
            <p>{{ sale.items.length }} products in this transaction</p>
          </div>
        </div>

        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Unit price</th>
                <th>Quantity</th>
                <th>Subtotal</th>
                <th>Discount</th>
                <th>Total</th>
              </tr>
            </thead>

            <tbody>
              <tr v-for="(item, index) in sale.items" :key="`${item.productId}-${index}`">
                <td>
                  <div class="product-name">
                    <strong>{{ item.productName }}</strong>
                    <span v-if="item.variantName">{{ item.variantName }}</span>
                  </div>
                </td>

                <td>{{ item.sku || '—' }}</td>
                <td>{{ money(item.unitPrice) }}</td>
                <td>{{ item.quantity }}</td>
                <td>{{ money(item.lineSubtotal) }}</td>
                <td>
                  {{ item.discount ? money(item.discount.amount) : '—' }}
                </td>
                <td class="table-total">{{ money(item.lineTotal) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="totals">
          <div class="detail-row">
            <span>Subtotal</span>
            <strong>{{ money(sale.subtotal) }}</strong>
          </div>

          <div class="detail-row">
            <span>Sale discount</span>
            <strong>{{ money(sale.discountAmount) }}</strong>
          </div>

          <div class="detail-row grand-total">
            <span>Grand total</span>
            <strong>{{ money(sale.grandTotal) }}</strong>
          </div>
        </div>
      </section>

      <!-- Payment history -->
      <section class="card content-card">
        <div class="section-heading">
          <div>
            <h3>Payment history</h3>
            <p>{{ sale.payments.length }} payment transactions</p>
          </div>
        </div>

        <div v-if="sale.payments.length === 0" class="empty-state">
          No payments have been recorded for this sale.
        </div>

        <div v-else class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Payment method</th>
                <th>Note</th>
                <th>Amount</th>
              </tr>
            </thead>

            <tbody>
              <tr v-for="(payment, index) in sale.payments" :key="index">
                <td>{{ formatDate(payment.paidAt) }}</td>
                <td>{{ paymentMethodLabel(payment.method) }}</td>
                <td>{{ payment.note || '—' }}</td>
                <td class="table-total">{{ money(payment.amount) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Refund history -->
      <section class="card content-card">
        <div class="section-heading">
          <div>
            <h3>Refund history</h3>
            <p>{{ sale.refunds.length }} refund transactions</p>
          </div>
        </div>

        <div v-if="sale.refunds.length === 0" class="empty-state">
          No refunds have been recorded.
        </div>

        <div v-else class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Reason</th>
                <th>Amount</th>
              </tr>
            </thead>

            <tbody>
              <tr v-for="(refund, index) in sale.refunds" :key="index">
                <td>{{ formatDate(refund.refundedAt) }}</td>
                <td>{{ refund.reason }}</td>
                <td class="table-total">{{ money(refund.amount) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Notes and cancellation -->
      <section v-if="sale.notes || sale.cancellationReason" class="card content-card">
        <h3>Additional information</h3>

        <div v-if="sale.notes" class="note-block">
          <span>Sale notes</span>
          <p>{{ sale.notes }}</p>
        </div>

        <div v-if="sale.cancellationReason" class="note-block">
          <span>Cancellation reason</span>
          <p>{{ sale.cancellationReason }}</p>
        </div>
      </section>
    </template>

  <!-- Assign customer to draft sale -->
  <div
    v-if="showAssignCustomer && canAssignCustomer && canUpdateSales"
    class="customer-assign-overlay"
    @click.self="closeAssignCustomer"
  >
    <section class="customer-assign-modal" role="dialog" aria-modal="true">
      <header class="customer-assign-header">
        <div>
          <h2>Assign Customer</h2>
          <p>Select an existing customer or create a new one.</p>
        </div>

        <button
          type="button"
          :disabled="customerAssigning"
          @click="closeAssignCustomer"
        >
          ×
        </button>
      </header>

      <div class="customer-assign-search">
        <input
          v-model="customerSearch"
          type="search"
          placeholder="Search customer name, phone or code..."
          :disabled="customerLoading || customerAssigning"
          @keydown.enter.prevent="loadCustomers"
        />

        <button
          type="button"
          class="secondary-button"
          :disabled="customerLoading || customerAssigning"
          @click="loadCustomers"
        >
          Search
        </button>

        <button
          v-if="can('customers.create')"
          type="button"
          class="primary-button"
          :disabled="customerAssigning || customerSaving"
          @click="showCreateCustomerForm = true; customerCreateError = ''"
        >
          + Create Customer
        </button>
      </div>

      <p v-if="customerError" class="action-error" role="alert">
        {{ customerError }}
      </p>

      <p v-if="customerLoading">
        Loading customers...
      </p>

      <div v-else-if="customers.length" class="customer-assign-list">
        <button
          v-for="customer in customers"
          :key="customer.id"
          type="button"
          class="customer-assign-option"
          :disabled="customerAssigning"
          @click="assignCustomer(customer)"
        >
          <span>
            <strong>
              {{ customer.companyName || customer.name || 'Unnamed customer' }}
            </strong>
            <small>
              {{ customer.customerCode }}
              <span v-if="customer.phone"> · {{ customer.phone }}</span>
            </small>
          </span>

          <span>
            {{ customerAssigning ? 'Assigning...' : 'Select' }}
          </span>
        </button>
      </div>

      <p v-else-if="!customerLoading">
        No active customers found.
      </p>
    </section>
  </div>

  <CustomerForm
    v-if="showCreateCustomerForm"
    :submitting="customerSaving"
    :initial-customer="null"
    :error="customerCreateError"
    @submit="handleCreateCustomer"
    @cancel="showCreateCustomerForm = false"
  />

  <PayWayCheckoutModal
    v-if="showPayWayModal && sale && businessId"
    :sale-id="sale.id"
    :business-id="businessId"
    :amount="sale.grandTotal"
    :currency="sale.currency"
    @completed="handlePayWayCompleted"
    @cancelled="handlePayWayCancelled"
  />

  <PaymentSuccessModal
    v-if="showSuccessModal && sale"
    :amount="sale.grandTotal"
    :currency="sale.currency"
    :method="successPaymentMethod"
    :invoice-number="sale.invoiceNumber"
    @close="handleSuccessClose"
  />

  <div
    v-if="sale && sale.status === 'completed'"
    class="invoice-print-container"
  >
    <SaleInvoice :sale="sale" :business="business" />
  </div>
  </div>
</template>

<style scoped lang="scss">
.sale-detail-view {
  padding: 28px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  color: #172033;
}

.page-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  h1 {
    margin: 12px 0 6px;
    font-size: 24px;
    font-weight: 700;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 14px;
  }
}

.back-link {
  color: #2f5bff;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}

.refresh-button,
.error-card button {
  padding: 9px 14px;
  border: 1px solid #dce2ea;
  border-radius: 8px;
  background: #fff;
  color: #344054;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.card,
.summary-card {
  border: 1px solid #e6eaf0;
  border-radius: 12px;
  background: #fff;
}

.sale-header {
  padding: 22px;
}

.sale-header-main {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;

  h2 {
    margin: 6px 0;
    font-size: 21px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 13px;
  }
}

.section-label,
.summary-card>span {
  color: #667085;
  font-size: 12px;
}

.status-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.status-badge,
.payment-badge {
  display: inline-flex;
  padding: 6px 10px;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 600;
}

.status-completed,
.payment-paid {
  color: #067647;
  background: #ecfdf3;
}

.status-draft,
.payment-unpaid {
  color: #b54708;
  background: #fffaeb;
}

.status-cancelled {
  color: #b42318;
  background: #fef3f2;
}

.payment-partial {
  color: #175cd3;
  background: #eff8ff;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.summary-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;

  strong {
    font-size: 20px;
    font-weight: 700;
  }
}

.amount-warning {
  color: #b54708;
}

.information-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.information-card {
  padding: 20px;

  h3 {
    margin: 0 0 20px;
    font-size: 16px;
  }
}

.customer-profile {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;

  >div:last-child {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  strong {
    font-size: 14px;
  }

  span {
    color: #667085;
    font-size: 12px;
  }
}

.customer-avatar {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: #eff4ff;
  color: #2f5bff;
  font-weight: 700;
}

.detail-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid #f0f2f5;

  &:last-child {
    border-bottom: 0;
  }

  span {
    color: #667085;
    font-size: 13px;
  }

  strong {
    font-size: 13px;
    text-align: right;
    overflow-wrap: anywhere;
  }
}

.content-card {
  padding: 20px;
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;

  h3 {
    margin: 0;
    font-size: 16px;
  }

  p {
    margin: 6px 0 0;
    color: #667085;
    font-size: 13px;
  }
}

.table-wrapper {
  width: 100%;
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  white-space: nowrap;

  th,
  td {
    padding: 13px 12px;
    border-bottom: 1px solid #eaecf0;
    text-align: left;
    font-size: 13px;
  }

  th {
    background: #f9fafb;
    color: #667085;
    font-weight: 600;
  }

  td {
    color: #344054;
  }
}

.product-name {
  display: flex;
  flex-direction: column;
  gap: 4px;

  strong {
    color: #172033;
  }

  span {
    color: #667085;
    font-size: 12px;
  }
}

.table-total {
  color: #172033;
  font-weight: 600;
}

.totals {
  width: min(100%, 360px);
  margin: 20px 0 0 auto;
}

.grand-total {
  border-top: 1px solid #e6eaf0;

  strong {
    font-size: 16px;
  }
}

.empty-state,
.state-card {
  padding: 28px;
  border: 1px dashed #dce2ea;
  border-radius: 8px;
  color: #667085;
  text-align: center;
  font-size: 14px;
}

.error-card {
  padding: 24px;
  border: 1px solid #fecdca;
  border-radius: 12px;
  background: #fff6f5;

  h2 {
    margin: 0 0 8px;
    color: #b42318;
    font-size: 17px;
  }

  p {
    color: #667085;
    font-size: 14px;
  }
}

.note-block {
  padding: 12px 0;

  span {
    color: #667085;
    font-size: 13px;
    font-weight: 600;
  }

  p {
    margin: 8px 0 0;
    font-size: 14px;
    white-space: pre-wrap;
  }
}

@media (max-width: 900px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .sale-detail-view {
    padding: 20px 14px;
  }

  .page-heading {
    align-items: flex-start;
  }

  .sale-header-main {
    flex-direction: column;
  }

  .information-grid,
  .summary-grid {
    grid-template-columns: 1fr;
  }
}

.sale-actions {
  padding: 20px;
}

.view-only-note {
  margin: 0;
  color: #667085;
  font-size: 13px;
}

.action-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;

  h3 {
    margin: 0 0 6px;
    font-size: 16px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 13px;
  }
}

.draft-payment-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.primary-button,
.secondary-button {
  padding: 10px 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
}

.primary-button {
  border: 1px solid #2f5bff;
  background: #2f5bff;
  color: #fff;
}

.secondary-button {
  border: 1px solid #dce2ea;
  background: #fff;
  color: #344054;
}

.confirmation-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  span {
    width: 100%;
    color: #b54708;
    font-size: 13px;
  }
}

.payment-form {
  max-width: 500px;
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid #eaecf0;

  h3 {
    margin: 0 0 18px;
    font-size: 16px;
  }
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 16px;

  label {
    font-size: 13px;
    font-weight: 600;
  }

  input,
  select,
  textarea {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid #d0d5dd;
    border-radius: 8px;
    font: inherit;
    font-size: 14px;
  }

  small {
    color: #667085;
    font-size: 12px;
  }
}

.form-actions {
  display: flex;
  gap: 10px;
}

.action-error {
  margin: 14px 0 0;
  color: #b42318;
  font-size: 13px;
}

.action-success {
  margin: 14px 0 0;
  color: #067647;
  font-size: 13px;
}

@media (max-width: 640px) {
  .action-content {
    align-items: flex-start;
    flex-direction: column;
  }
}

.heading-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.print-button {
  padding: 9px 14px;
  border: 1px solid #2f5bff;
  border-radius: 8px;
  background: #2f5bff;
  color: #fff;
  cursor: pointer;

  &:hover {
    background: #264785;
  }
}

.invoice-print-container {
  display: none;
}

@media print {
  :global(body *) {
    visibility: hidden !important;
  }

  :global(.invoice-print-container),
  :global(.invoice-print-container *) {
    visibility: visible !important;
  }

  :global(.invoice-print-container) {
    display: block !important;
    position: absolute;
    inset: 0;
    width: 100%;
    background: #fff;
  }

  .sale-detail-view {
    display: block;
    padding: 0;
  }

  .heading-actions,
  .page-heading {
    display: none !important;
  }

  @page {
    size: A4;
    margin: 12mm;
  }
}


.customer-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.customer-heading h3 {
  margin: 0;
}

.customer-assign-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.5);
}

.customer-assign-modal {
  width: 100%;
  max-width: 600px;
  max-height: 80vh;
  overflow-y: auto;
  padding: 24px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.2);
}

.customer-assign-header,
.customer-assign-search,
.customer-assign-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.customer-assign-header {
  margin-bottom: 20px;
}

.customer-assign-header h2 {
  margin: 0 0 5px;
}

.customer-assign-search {
  margin-bottom: 16px;
}

.customer-assign-search input {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid #d0d5dd;
  border-radius: 6px;
}

.customer-assign-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.customer-assign-option {
  width: 100%;
  padding: 12px;
  text-align: left;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
  cursor: pointer;
}

.customer-assign-option:hover {
  background: #f8fafc;
}

.customer-assign-option span:first-child {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.customer-assign-option small {
  color: #667085;
}

</style>
