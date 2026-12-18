<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type {
  Purchase,
  PurchasePaymentMethod,
  PurchaseStatus,
} from '~/types/purchases'
import { getApiErrorMessage } from '@utils/api-error'
import usePermissions from '@composables/usePermissions'

const props = defineProps<{
  purchaseId: string
}>()

const { $purchaseService } = useNuxtApp()
const { business, loadBusiness } = useBusiness()
const { can } = usePermissions()

const purchase = ref<Purchase | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const actionLoading = ref(false)
const actionError = ref('')
const actionSuccess = ref('')

const showReceiveConfirmation = ref(false)
const showDeleteConfirmation = ref(false)
const showCancelForm = ref(false)
const cancelReason = ref('')

const payingMethod = ref<PurchasePaymentMethod | null>(null)

let requestId = 0

const businessId = computed(() => business.value?.id ?? '')

const supplierName = computed(() =>
  purchase.value?.supplier?.name || 'No supplier',
)

const totalPaid = computed(() =>
  purchase.value?.payments.reduce(
    (sum, payment) => sum + Number(payment.amount),
    0,
  ) ?? 0,
)

const outstanding = computed(() => {
  if (!purchase.value) return 0
  return Math.max(Number(purchase.value.grandTotal) - totalPaid.value, 0)
})

const canUpdatePurchases = computed(() => can('purchases.update'))
const canReceivePurchases = computed(() => can('purchases.receive'))
const canCancelPurchases = computed(() => can('purchases.cancel'))

const totalUnits = computed(() =>
  purchase.value?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0,
)

const paidPercent = computed(() => {
  if (!purchase.value) return 0
  const total = Number(purchase.value.grandTotal)
  if (total <= 0) return 100
  return Math.min(100, Math.round((totalPaid.value / total) * 100))
})

const canRecordPayment = computed(() =>
  purchase.value?.status === 'completed' && outstanding.value > 0,
)

const hasSupplierPayments = computed(
  () => (purchase.value?.payments.length ?? 0) > 0,
)

const stockStateLabel = computed(() => {
  if (!purchase.value) return ''
  if (purchase.value.status === 'completed') return 'Stock received'
  if (purchase.value.status === 'cancelled') return 'Stock restored'
  return 'Pending receipt'
})

const paymentState = computed(() => {
  if (!purchase.value) return 'draft'
  if (purchase.value.status === 'draft') return 'draft'
  if (purchase.value.status === 'cancelled') return 'cancelled'
  if (totalPaid.value <= 0) return 'unpaid'
  if (outstanding.value <= 0) return 'paid'
  return 'partial'
})

const paymentStateLabel = computed(() => ({
  draft: 'Not received yet',
  cancelled: 'Purchase cancelled',
  unpaid: 'Unpaid',
  partial: 'Partially paid',
  paid: 'Paid',
}[paymentState.value]))

function formatAmount(amount: number | string, currency = purchase.value?.currency || 'USD') {
  const value = Number(amount)

  if (!Number.isFinite(value)) return String(amount)

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: currency === 'USD' ? 2 : 0,
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(value)
}

function money(amount: number | string) {
  return `${formatAmount(amount)} ${purchase.value?.currency || ''}`.trim()
}

function formatDate(value: Date | string | null) {
  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function statusLabel(status: PurchaseStatus) {
  if (status === 'completed') return 'Received'
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function paymentMethodLabel(method: string) {
  const labels: Record<string, string> = {
    cash: 'Cash',
    bank_transfer: 'Bank transfer',
    other: 'Other',
  }

  return labels[method] || method
}

function discountLabel() {
  if (!purchase.value?.discount) return '—'
  return purchase.value.discount.type === 'percentage'
    ? `${purchase.value.discount.value}%`
    : purchase.value.discount.value
}

async function loadPurchase() {
  if (!props.purchaseId || !businessId.value) return

  const currentRequestId = ++requestId
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $purchaseService.getPurchase(
      props.purchaseId,
      businessId.value,
    )

    if (currentRequestId !== requestId) return

    purchase.value = result
  } catch (error) {
    if (currentRequestId !== requestId) return

    purchase.value = null
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load purchase details.',
    )
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

async function receivePurchase() {
  if (!purchase.value || !businessId.value || actionLoading.value) return

  actionLoading.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    purchase.value = await $purchaseService.completePurchase(
      purchase.value.id,
      businessId.value,
    )

    showReceiveConfirmation.value = false
    actionSuccess.value =
      'Purchase received. Stock has been added to inventory.'
  } catch (error) {
    actionError.value = getApiErrorMessage(
      error,
      'Unable to receive this purchase.',
    )
  } finally {
    actionLoading.value = false
  }
}

async function deleteDraft() {
  if (!purchase.value || !businessId.value || actionLoading.value) return

  actionLoading.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    await $purchaseService.deleteDraftPurchase(
      purchase.value.id,
      businessId.value,
    )
    await navigateTo('/purchases')
  } catch (error) {
    actionError.value = getApiErrorMessage(
      error,
      'Unable to delete this draft purchase.',
    )
    showDeleteConfirmation.value = false
  } finally {
    actionLoading.value = false
  }
}

async function cancelPurchase() {
  if (!purchase.value || !businessId.value || actionLoading.value) return

  if (!cancelReason.value.trim()) {
    actionError.value = 'Please enter a reason for cancelling this purchase.'
    return
  }

  actionLoading.value = true
  actionError.value = ''
  actionSuccess.value = ''

  try {
    purchase.value = await $purchaseService.cancelPurchase(
      purchase.value.id,
      businessId.value,
      { reason: cancelReason.value },
    )

    showCancelForm.value = false
    cancelReason.value = ''
    actionSuccess.value =
      'Purchase cancelled. Stock has been removed from inventory.'
  } catch (error) {
    actionError.value = getApiErrorMessage(
      error,
      'Unable to cancel this purchase.',
    )
  } finally {
    actionLoading.value = false
  }
}

async function payOutstanding(method: 'cash' | 'bank_transfer') {
  if (!purchase.value || !businessId.value || actionLoading.value) return

  if (!canRecordPayment.value) {
    actionError.value = 'There is no outstanding balance to pay.'
    return
  }

  actionLoading.value = true
  payingMethod.value = method
  actionError.value = ''
  actionSuccess.value = ''

  try {
    const amount = outstanding.value

    purchase.value = await $purchaseService.recordPayment(
      purchase.value.id,
      businessId.value,
      {
        amount,
        method,
      },
    )

    actionSuccess.value =
      `${method === 'cash' ? 'Cash' : 'Bank transfer'} payment recorded successfully.`
  } catch (error) {
    actionError.value = getApiErrorMessage(
      error,
      'Unable to record supplier payment.',
    )
  } finally {
    actionLoading.value = false
    payingMethod.value = null
  }
}

onMounted(async () => {
  await loadBusiness()
  await loadPurchase()
})
</script>

<template>
  <div class="purchase-detail-view">
    <header class="page-heading">
      <div>
        <NuxtLink to="/purchases" class="back-link">
          <span>←</span> Back to Purchases
        </NuxtLink>

        <span class="eyebrow">Purchase order</span>
        <h1>{{ purchase?.purchaseNumber || 'Purchase Details' }}</h1>
        <p>
          Review the supplier bill, received stock and payment history.
        </p>
      </div>

      <button
        type="button"
        class="secondary-button"
        :disabled="loading"
        @click="loadPurchase"
      >
        <Icon name="lucide:refresh-cw" />
        Refresh
      </button>
    </header>

    <div v-if="loading" class="page-state">
      <span class="loader"></span>
      <p>Loading purchase details...</p>
    </div>

    <div v-else-if="!purchase" class="page-state error-state">
      <Icon name="lucide:circle-exclamation-point" />
      <p>{{ errorMessage || 'Purchase not found.' }}</p>
      <button type="button" class="secondary-button" @click="loadPurchase">
        Try again
      </button>
    </div>

    <template v-else>
      <div v-if="actionError" class="message-banner error-banner" role="alert">
        <Icon name="lucide:circle-exclamation-point" />
        <span>{{ actionError }}</span>
        <button type="button" aria-label="Dismiss" @click="actionError = ''">×</button>
      </div>

      <div v-if="actionSuccess" class="message-banner success-banner" role="status">
        <Icon name="lucide:circle-check" />
        <span>{{ actionSuccess }}</span>
        <button type="button" aria-label="Dismiss" @click="actionSuccess = ''">×</button>
      </div>

      <section class="summary-grid">
        <article class="summary-card">
          <span class="summary-label">Total</span>
          <strong>{{ money(purchase.grandTotal) }}</strong>
          <small>{{ purchase.items.length }} product {{ purchase.items.length === 1 ? 'line' : 'lines' }}</small>
        </article>
        <article class="summary-card">
          <span class="summary-label">Paid</span>
          <strong class="summary-green">{{ money(totalPaid) }}</strong>
          <small>{{ paymentStateLabel }}</small>
        </article>
        <article class="summary-card">
          <span class="summary-label">Outstanding</span>
          <strong class="summary-orange">{{ money(outstanding) }}</strong>
          <small>{{ canRecordPayment ? 'Ready for supplier payment' : 'Balance to pay' }}</small>
        </article>
        <article class="summary-card">
          <span class="summary-label">Units</span>
          <strong>{{ totalUnits }}</strong>
          <small>{{ stockStateLabel }}</small>
        </article>
      </section>

      <section v-if="purchase.status === 'draft'" class="card action-card">
        <div class="action-main">
          <span class="action-icon"><Icon name="lucide:package-check" /></span>
          <div>
            <h2>Receive this purchase</h2>
            <p>
              Receiving adds {{ totalUnits }} units to inventory and generates
              a purchase order number.
            </p>
          </div>
        </div>

        <div class="action-buttons">
          <NuxtLink
            v-if="canUpdatePurchases && !showReceiveConfirmation && !showDeleteConfirmation"
            :to="`/purchases/edit/${purchase.id}`"
            class="secondary-button"
          >
            <Icon name="lucide:pencil" />
            Edit Draft
          </NuxtLink>

          <button
            v-if="canReceivePurchases && !showReceiveConfirmation"
            type="button"
            class="primary-button"
            :disabled="actionLoading"
            @click="showReceiveConfirmation = true; showDeleteConfirmation = false"
          >
            <Icon name="lucide:package-check" />
            Receive Purchase
          </button>

          <button
            v-if="canUpdatePurchases && !showDeleteConfirmation"
            type="button"
            class="danger-ghost-button"
            :disabled="actionLoading"
            @click="showDeleteConfirmation = true; showReceiveConfirmation = false"
          >
            Delete Draft
          </button>
        </div>

        <p
          v-if="!canUpdatePurchases && !canReceivePurchases"
          class="view-only-note"
        >
          You have view-only access to this purchase.
        </p>

        <div v-if="showReceiveConfirmation" class="inline-confirm">
          <p>Receive stock for this purchase and mark it as completed?</p>
          <div>
            <button
              type="button"
              class="primary-button"
              :disabled="actionLoading"
              @click="receivePurchase"
            >
              {{ actionLoading ? 'Receiving...' : 'Yes, receive stock' }}
            </button>
            <button
              type="button"
              class="secondary-button"
              :disabled="actionLoading"
              @click="showReceiveConfirmation = false"
            >
              Cancel
            </button>
          </div>
        </div>

        <div v-if="showDeleteConfirmation" class="inline-confirm danger-confirm">
          <p>Delete this draft purchase? This cannot be undone.</p>
          <div>
            <button
              type="button"
              class="danger-button"
              :disabled="actionLoading"
              @click="deleteDraft"
            >
              {{ actionLoading ? 'Deleting...' : 'Delete purchase' }}
            </button>
            <button
              type="button"
              class="secondary-button"
              :disabled="actionLoading"
              @click="showDeleteConfirmation = false"
            >
              Keep draft
            </button>
          </div>
        </div>
      </section>

      <section
        v-else-if="purchase.status === 'completed' && !hasSupplierPayments"
        class="card action-card compact-action-card"
      >
        <div class="action-main">
          <span class="action-icon action-icon-soft"><Icon name="lucide:shield-exclamation-point" /></span>
          <div>
            <h2>Need to cancel this purchase?</h2>
            <p>
              Cancelling removes the received quantities from inventory.
              Stock that has already been sold cannot be reversed.
            </p>
          </div>
        </div>

        <template v-if="canCancelPurchases">
          <button
            v-if="!showCancelForm"
            type="button"
            class="danger-ghost-button"
            :disabled="actionLoading"
            @click="showCancelForm = true"
          >
            Cancel Purchase
          </button>

          <div v-else class="cancel-form">
            <label for="purchase-cancel-reason">Reason for cancellation</label>
            <textarea
              id="purchase-cancel-reason"
              v-model="cancelReason"
              rows="2"
              maxlength="500"
              placeholder="e.g. Wrong supplier bill or damaged goods"
            />
            <div class="action-buttons">
              <button
                type="button"
                class="danger-button"
                :disabled="actionLoading || !cancelReason.trim()"
                @click="cancelPurchase"
              >
                {{ actionLoading ? 'Cancelling...' : 'Confirm Cancellation' }}
              </button>
              <button
                type="button"
                class="secondary-button"
                :disabled="actionLoading"
                @click="showCancelForm = false; cancelReason = ''"
              >
                Keep Purchase
              </button>
            </div>
          </div>
        </template>

        <p v-else class="view-only-note">
          You have view-only access to this purchase.
        </p>
      </section>

      <section v-else-if="purchase.status === 'completed'" class="card lock-note-card">
        <Icon name="lucide:lock-keyhole" />
        <span>
          Supplier payments have been recorded for this purchase, so it can no
          longer be cancelled.
        </span>
      </section>

      <section v-else class="card cancelled-card">
        <span class="action-icon action-icon-danger"><Icon name="lucide:circle-x" /></span>
        <div>
          <h2>This purchase was cancelled</h2>
          <p>
            <strong>Reason:</strong> {{ purchase.cancellationReason || 'No reason provided' }}
            · {{ formatDate(purchase.cancelledAt) }}
          </p>
        </div>
      </section>

      <div class="detail-grid">
        <div class="main-column">
          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Supplier & bill</span>
                <h2>Purchase information</h2>
              </div>
              <span class="status-badge" :class="`status-${purchase.status}`">
                <span class="status-dot" />
                {{ statusLabel(purchase.status) }}
              </span>
            </div>

            <dl class="info-grid">
              <div>
                <dt>Supplier</dt>
                <dd>{{ supplierName }}</dd>
              </div>
              <div>
                <dt>Supplier invoice</dt>
                <dd>{{ purchase.supplierInvoiceNumber || '—' }}</dd>
              </div>
              <div>
                <dt>Supplier phone</dt>
                <dd>{{ purchase.supplier?.phone || '—' }}</dd>
              </div>
              <div>
                <dt>Supplier email</dt>
                <dd>{{ purchase.supplier?.email || '—' }}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{{ formatDate(purchase.createdAt) }}</dd>
              </div>
              <div>
                <dt>Received</dt>
                <dd>{{ formatDate(purchase.receivedAt) }}</dd>
              </div>
              <div v-if="purchase.supplier?.address" class="info-full">
                <dt>Address</dt>
                <dd>{{ purchase.supplier.address }}</dd>
              </div>
            </dl>

            <div v-if="purchase.notes" class="notes-block">
              <span>Notes</span>
              <p>{{ purchase.notes }}</p>
            </div>
          </section>

          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Order details</span>
                <h2>Purchase items</h2>
              </div>
              <span class="muted-count">
                {{ purchase.items.length }} {{ purchase.items.length === 1 ? 'line' : 'lines' }}
              </span>
            </div>

            <div class="table-wrap">
              <table class="items-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU</th>
                    <th>Qty</th>
                    <th>Unit cost</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(item, index) in purchase.items" :key="index">
                    <td>
                      <strong>{{ item.productName }}</strong>
                      <small v-if="item.variantName">{{ item.variantName }}</small>
                    </td>
                    <td>{{ item.sku || '—' }}</td>
                    <td>{{ item.quantity }}</td>
                    <td>{{ formatAmount(item.unitCost) }}</td>
                    <td class="item-total">{{ formatAmount(item.lineTotal) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <dl class="totals-block">
              <div>
                <dt>Subtotal</dt>
                <dd>{{ money(purchase.subtotal) }}</dd>
              </div>
              <div>
                <dt>Discount <small v-if="purchase.discount">({{ discountLabel() }})</small></dt>
                <dd>− {{ money(purchase.discountAmount) }}</dd>
              </div>
              <div class="grand-total">
                <dt>Grand total</dt>
                <dd>{{ money(purchase.grandTotal) }}</dd>
              </div>
            </dl>
          </section>
        </div>

        <aside class="side-column">
          <section class="card payment-card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Supplier payments</span>
                <h2>Payment summary</h2>
              </div>
              <span class="payment-badge" :class="`payment-${paymentState}`">
                {{ paymentStateLabel }}
              </span>
            </div>

            <div class="payment-progress-block">
              <div class="payment-progress-top">
                <span>Paid {{ paidPercent }}%</span>
                <strong>{{ money(outstanding) }} due</strong>
              </div>
              <div class="progress-track">
                <span :style="{ width: `${paidPercent}%` }" />
              </div>
              <div class="payment-values">
                <span><small>Paid</small>{{ money(totalPaid) }}</span>
                <span><small>Total</small>{{ money(purchase.grandTotal) }}</span>
              </div>
            </div>

            <div v-if="canRecordPayment && canUpdatePurchases" class="payment-methods">
              <span class="payment-methods-label">
                Pay {{ money(outstanding) }} with
              </span>
              <div class="payment-method-buttons">
                <button
                  type="button"
                  class="payment-method-button payment-method-cash"
                  :disabled="actionLoading"
                  @click="payOutstanding('cash')"
                >
                  <Icon name="lucide:banknote" />
                  {{
                    payingMethod === 'cash' && actionLoading
                      ? 'Recording...'
                      : 'Cash'
                  }}
                </button>
                <button
                  type="button"
                  class="payment-method-button payment-method-bank"
                  :disabled="actionLoading"
                  @click="payOutstanding('bank_transfer')"
                >
                  <Icon name="lucide:landmark" />
                  {{
                    payingMethod === 'bank_transfer' && actionLoading
                      ? 'Recording...'
                      : 'Bank Transfer'
                  }}
                </button>
              </div>
            </div>

            <div
              v-else-if="purchase.status === 'completed' && outstanding <= 0"
              class="paid-in-full"
            >
              <Icon name="lucide:circle-check" />
              Paid in full
            </div>

            <div class="payment-history">
              <h3>Payment history</h3>

              <p v-if="!purchase.payments.length" class="empty-note">
                {{
                  purchase.status === 'completed'
                    ? 'No supplier payments recorded yet.'
                    : 'Payments are available after the purchase is received.'
                }}
              </p>

              <ul v-else>
                <li v-for="(payment, index) in purchase.payments" :key="index">
                  <span class="payment-history-icon">
                    <Icon name="lucide:arrow-up-right" />
                  </span>
                  <div>
                    <strong>{{ money(payment.amount) }}</strong>
                    <small>
                      {{ paymentMethodLabel(payment.method) }} ·
                      {{ formatDate(payment.paidAt) }}
                    </small>
                    <small v-if="payment.note">{{ payment.note }}</small>
                  </div>
                </li>
              </ul>
            </div>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
.purchase-detail-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
}

.page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;

  h1 {
    margin: 7px 0 5px;
    color: #172033;
    font-size: 28px;
    font-weight: 750;
    letter-spacing: -0.6px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 13px;
  }
}

.back-link {
  display: inline-block;
  color: #3156a3;
  font-size: 13px;
  font-weight: 650;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.eyebrow {
  display: block;
  margin-top: 13px;
  color: #3156a3;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.secondary-button,
.primary-button,
.danger-ghost-button,
.danger-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 39px;
  padding: 9px 14px;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  text-decoration: none;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.secondary-button {
  border: 1px solid #d9dee9;
  background: #fff;
  color: #475467;

  &:hover:not(:disabled) {
    background: #f8fafc;
  }
}

.primary-button {
  border: 1px solid #3156a3;
  background: #3156a3;
  color: #fff;

  &:hover:not(:disabled) {
    background: #274886;
  }
}

.danger-ghost-button {
  border: 1px solid #fecdca;
  background: #fff;
  color: #b42318;

  &:hover:not(:disabled) {
    background: #fef3f2;
  }
}

.danger-button {
  border: 1px solid #b42318;
  background: #b42318;
  color: #fff;

  &:hover:not(:disabled) {
    background: #912018;
  }
}

.full-width {
  width: 100%;
}

.page-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 300px;
  padding: 35px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  color: #667085;
  text-align: center;

  p {
    margin: 0;
  }

  > .iconify {
    color: #b42318;
    font-size: 32px;
  }
}

.loader {
  width: 28px;
  height: 28px;
  border: 3px solid #e0e5ed;
  border-top-color: #3156a3;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.message-banner {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 12px 14px;
  border-radius: 10px;
  font-size: 12px;

  span {
    flex: 1;
  }

  button {
    border: 0;
    background: none;
    color: inherit;
    font-size: 18px;
    cursor: pointer;
  }
}

.error-banner {
  border: 1px solid #fecdca;
  background: #fef3f2;
  color: #b42318;
}

.success-banner {
  border: 1px solid #b7ebcd;
  background: #ecfdf3;
  color: #027a48;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.summary-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 15px 16px;
  border: 1px solid #e8ecf2;
  border-radius: 12px;
  background: #fff;

  strong {
    color: #172033;
    font-size: 20px;
    font-weight: 750;
  }

  small {
    color: #98a2b3;
    font-size: 11px;
  }
}

.summary-label {
  color: #7b8499;
  font-size: 11px;
  font-weight: 650;
}

.summary-green {
  color: #027a48 !important;
}

.summary-orange {
  color: #c2410c !important;
}

.card {
  min-width: 0;
  padding: 19px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 4px 16px rgb(16 24 40 / 3%);
}

.action-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 19px;
  background: #fbfcff;
}

.compact-action-card {
  align-items: flex-start;
}

.action-main {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  flex: 1 1 420px;

  h2 {
    margin: 0 0 4px;
    color: #172033;
    font-size: 15px;
    font-weight: 700;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 12px;
    line-height: 1.55;
  }
}

.action-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 18px;
}

.action-icon-soft {
  background: #fff7ed;
  color: #c2410c;
}

.action-icon-danger {
  background: #fef2f2;
  color: #b42318;
}

.action-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.view-only-note {
  margin: 0;
  color: #667085;
  font-size: 12px;
}

.inline-confirm {
  flex-basis: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border: 1px solid #b7ebcd;
  border-radius: 9px;
  background: #f0fdf6;

  p {
    margin: 0;
    color: #027a48;
    font-size: 12px;
    font-weight: 600;
  }

  > div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
}

.danger-confirm {
  border-color: #fecdca;
  background: #fff8f7;

  p {
    color: #b42318;
  }
}

.cancel-form {
  flex-basis: 100%;
  display: flex;
  flex-direction: column;
  gap: 7px;

  label {
    color: #667085;
    font-size: 11px;
    font-weight: 600;
  }

  textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 8px 10px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;
    resize: vertical;

    &:focus {
      border-color: #8da5db;
      box-shadow: 0 0 0 3px rgb(49 86 163 / 10%);
    }
  }
}

.cancelled-card {
  display: flex;
  align-items: center;
  gap: 11px;
  background: #fffafa;

  h2 {
    margin: 0 0 4px;
    color: #7a271a;
    font-size: 15px;
  }

  p {
    margin: 0;
    color: #b42318;
    font-size: 12px;
    line-height: 1.5;
  }
}

.lock-note-card {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 13px 16px;
  background: #f8fafc;
  color: #667085;
  font-size: 12px;
  line-height: 1.5;

  > .iconify {
    flex: none;
    color: #98a2b3;
    font-size: 16px;
  }
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(310px, 0.9fr);
  align-items: start;
  gap: 16px;
}

.main-column,
.side-column {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.card-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 15px;

  h2 {
    margin: 3px 0 0;
    color: #172033;
    font-size: 16px;
    font-weight: 700;
  }
}

.card-eyebrow {
  color: #98a2b3;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.status-badge,
.payment-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.status-draft {
  background: #fff7ed;
  color: #c2410c;
}

.status-completed {
  background: #ecfdf3;
  color: #027a48;
}

.status-cancelled {
  background: #fef2f2;
  color: #b91c1c;
}

.payment-paid {
  background: #ecfdf3;
  color: #027a48;
}

.payment-partial {
  background: #eff6ff;
  color: #1d4ed8;
}

.payment-unpaid {
  background: #fff7ed;
  color: #c2410c;
}

.payment-draft,
.payment-cancelled {
  background: #f5f6fa;
  color: #667085;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 20px;
  margin: 0;

  dt {
    margin-bottom: 4px;
    color: #98a2b3;
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  dd {
    margin: 0;
    color: #344054;
    font-size: 12px;
    font-weight: 550;
    overflow-wrap: anywhere;
  }
}

.info-full {
  grid-column: 1 / -1;
}

.notes-block {
  padding-top: 14px;
  margin-top: 15px;
  border-top: 1px solid #eef0f4;

  span {
    color: #98a2b3;
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  p {
    margin: 5px 0 0;
    color: #475467;
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
  }
}

.muted-count {
  color: #98a2b3;
  font-size: 11px;
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid #eef0f4;
  border-radius: 9px;
}

.items-table {
  width: 100%;
  min-width: 520px;
  border-collapse: collapse;

  th,
  td {
    padding: 10px 12px;
    border-bottom: 1px solid #f2f4f7;
    text-align: left;
    font-size: 12px;
  }

  th {
    background: #f8fafc;
    color: #7b8499;
    font-size: 10px;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  td {
    color: #475467;
    vertical-align: top;
  }

  td:last-child {
    text-align: right;
  }

  tbody tr:last-child td {
    border-bottom: 0;
  }

  strong {
    display: block;
    color: #172033;
    font-size: 12px;
    font-weight: 650;
  }

  small {
    display: block;
    margin-top: 3px;
    color: #98a2b3;
    font-size: 10px;
  }
}

.item-total {
  color: #172033 !important;
  font-weight: 700;
}

.totals-block {
  display: grid;
  gap: 8px;
  width: min(300px, 100%);
  margin: 15px 0 0 auto;

  div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 14px;
  }

  dt {
    color: #667085;
    font-size: 11px;
  }

  dd {
    margin: 0;
    color: #344054;
    font-size: 12px;
    font-weight: 650;
  }

  .grand-total {
    padding-top: 9px;
    border-top: 1px solid #e5eaf2;

    dt {
      color: #172033;
      font-weight: 700;
    }

    dd {
      color: #3156a3;
      font-size: 17px;
      font-weight: 750;
    }
  }
}

.payment-progress-block {
  margin-bottom: 14px;
}

.payment-methods {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.payment-methods-label {
  color: #667085;
  font-size: 11px;
  font-weight: 600;
}

.payment-method-buttons {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.payment-method-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 41px;
  padding: 9px 10px;
  border: 1px solid;
  border-radius: 9px;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.16s ease;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.payment-method-cash {
  border-color: #b7ebcd;
  background: #ecfdf3;
  color: #027a48;

  &:hover:not(:disabled) {
    background: #d1fae5;
  }
}

.payment-method-bank {
  border-color: #c9d5ef;
  background: #eef4ff;
  color: #3156a3;

  &:hover:not(:disabled) {
    background: #e1ebff;
  }
}

.paid-in-full {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 11px 12px;
  border: 1px solid #b7ebcd;
  border-radius: 9px;
  background: #ecfdf3;
  color: #027a48;
  font-size: 12px;
  font-weight: 700;
}

.payment-progress-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;

  span {
    color: #667085;
    font-size: 11px;
  }

  strong {
    color: #c2410c;
    font-size: 12px;
  }
}

.progress-track {
  height: 7px;
  overflow: hidden;
  border-radius: 20px;
  background: #eef1f6;

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: #16834b;
    transition: width 0.3s ease;
  }
}

.payment-values {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;

  span {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: #344054;
    font-size: 11px;
    font-weight: 650;
  }

  span:last-child {
    align-items: flex-end;
  }

  small {
    color: #98a2b3;
    font-size: 10px;
    font-weight: 500;
  }
}

.payment-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  margin-top: 12px;
  border: 1px solid #e8ecf2;
  border-radius: 10px;
  background: #fbfcfe;

  label {
    margin-top: 4px;
    color: #667085;
    font-size: 11px;
    font-weight: 600;
  }

  input,
  select,
  textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 8px 9px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fff;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;
  }

  textarea {
    resize: vertical;
  }
}

.form-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.payment-history {
  padding-top: 15px;
  margin-top: 16px;
  border-top: 1px solid #eef0f4;

  h3 {
    margin: 0 0 9px;
    color: #172033;
    font-size: 13px;
    font-weight: 700;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }

  li strong {
    display: block;
    color: #172033;
    font-size: 12px;
  }

  li small {
    display: block;
    margin-top: 2px;
    color: #98a2b3;
    font-size: 10px;
    line-height: 1.4;
  }
}

.payment-history-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: #ecfdf3;
  color: #027a48;
  font-size: 14px;
}

.empty-note {
  margin: 0;
  color: #98a2b3;
  font-size: 11px;
  line-height: 1.6;
}

@media (max-width: 1000px) {
  .detail-grid {
    grid-template-columns: 1fr;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .page-heading {
    flex-direction: column;
  }

  .info-grid {
    grid-template-columns: 1fr;
  }

  .summary-grid {
    grid-template-columns: 1fr;
  }

  .inline-confirm {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
