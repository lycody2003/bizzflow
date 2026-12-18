<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Purchase, PurchaseStatus } from '~/types/purchases'
import BaseDataTable from '@components/data-table/BaseDataTable.vue'
import BasePagination from '@components/data-table/BasePagination.vue'
import usePermissions from '@composables/usePermissions'

const { $purchaseService } = useNuxtApp()
const { business, loadBusiness } = useBusiness()
const { can } = usePermissions()

const purchases = ref<Purchase[]>([])
const loading = ref(false)
const errorMessage = ref('')
const page = ref(1)
const limit = ref(10)
const total = ref(0)
const statusFilter = ref<'all' | PurchaseStatus>('all')
const searchQuery = ref('')

let requestId = 0
let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined

const businessId = computed(() => business.value?.id ?? '')

const statusOptions = [
  { label: 'All', value: 'all' },
  { label: 'Draft', value: 'draft' },
  { label: 'Received', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' },
] as const

const pageValueSummary = computed(() => {
  const totals = new Map<Purchase['currency'], number>()

  for (const purchase of purchases.value) {
    totals.set(
      purchase.currency,
      (totals.get(purchase.currency) || 0) + Number(purchase.grandTotal || 0),
    )
  }

  if (!totals.size) return '—'

  return Array.from(totals.entries())
    .map(([currency, value]) => `${formatAmount(String(value), currency)} ${currency}`)
    .join(' · ')
})

async function loadPurchases() {
  if (!businessId.value) {
    purchases.value = []
    return
  }

  const currentRequestId = ++requestId
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $purchaseService.getPurchases(businessId.value, {
      page: page.value,
      limit: limit.value,
      search: searchQuery.value.trim() || undefined,
      ...(statusFilter.value !== 'all'
        ? { status: statusFilter.value }
        : {}),
    })

    if (currentRequestId !== requestId) return

    purchases.value = result.items
    total.value = result.pagination.total
  } catch (error) {
    if (currentRequestId !== requestId) return

    purchases.value = []
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Unable to load purchases.'
  } finally {
    if (currentRequestId === requestId) {
      loading.value = false
    }
  }
}

function changeStatus(status: 'all' | PurchaseStatus) {
  statusFilter.value = status
  page.value = 1
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function formatAmount(amount: string, currency: Purchase['currency']) {
  const value = Number(amount)

  if (!Number.isFinite(value)) return amount

  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: currency === 'USD' ? 2 : 0,
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(value)
}

function supplierName(purchase: Purchase) {
  return purchase.supplier?.name || 'No supplier'
}

function paymentState(purchase: Purchase) {
  if (purchase.status === 'draft') return 'draft'
  if (purchase.status === 'cancelled') return 'cancelled'

  const paid = purchase.payments.reduce(
    (sum, payment) => sum + Number(payment.amount),
    0,
  )

  if (paid <= 0) return 'unpaid'
  if (paid >= Number(purchase.grandTotal)) return 'paid'
  return 'partial'
}

function paymentStateLabel(state: string) {
  return {
    draft: '—',
    cancelled: '—',
    unpaid: 'Unpaid',
    partial: 'Partial',
    paid: 'Paid',
  }[state] || '—'
}

function statusLabel(status: PurchaseStatus) {
  if (status === 'completed') return 'Received'
  return status.charAt(0).toUpperCase() + status.slice(1)
}

watch([page, limit, statusFilter, businessId], () => {
  void loadPurchases()
})

watch(searchQuery, () => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
  }

  searchDebounceTimer = setTimeout(() => {
    if (page.value !== 1) {
      page.value = 1
    } else {
      void loadPurchases()
    }
  }, 350)
})

onBeforeUnmount(() => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
  }
})

onMounted(async () => {
  await loadBusiness()
  await loadPurchases()
})
</script>

<template>
  <div class="purchases-view">
    <header class="page-header">
      <div class="heading-copy">
        <span class="eyebrow">Procurement</span>
        <h1>Purchases</h1>
        <p>Track supplier bills, receive stock, and manage supplier payments.</p>
      </div>

      <div class="header-actions">
        <button
          type="button"
          class="icon-button"
          :disabled="loading"
          aria-label="Refresh purchases"
          title="Refresh"
          @click="loadPurchases"
        >
          <Icon name="lucide:refresh-cw" />
        </button>

        <NuxtLink v-if="can('purchases.create')" to="/purchases/new" class="primary-button">
          <Icon name="lucide:plus" />
          New Purchase
        </NuxtLink>
      </div>
    </header>

    <section class="purchase-overview">
      <div class="overview-card">
        <span class="overview-icon"><Icon name="lucide:receipt-text" /></span>
        <div>
          <small>Total purchases</small>
          <strong>{{ total }}</strong>
        </div>
      </div>

      <div class="overview-card">
        <span class="overview-icon overview-icon-blue">
          <Icon name="lucide:package-check" />
        </span>
        <div>
          <small>Value on this page</small>
          <strong class="overview-value">{{ pageValueSummary }}</strong>
        </div>
      </div>

      <div class="overview-card overview-tip">
        <span class="overview-icon overview-icon-green">
          <Icon name="lucide:lightbulb" />
        </span>
        <div>
          <small>Stock receiving</small>
          <p>Receiving a purchase automatically adds its items to inventory.</p>
        </div>
      </div>
    </section>

    <section class="purchases-panel">
      <div class="purchases-toolbar">
        <div
          class="status-filters"
          role="group"
          aria-label="Filter purchases by status"
        >
          <button
            v-for="option in statusOptions"
            :key="option.value"
            type="button"
            :class="{ active: statusFilter === option.value }"
            @click="changeStatus(option.value)"
          >
            {{ option.label }}
          </button>
        </div>

        <div class="search-field">
          <Icon name="lucide:search" class="search-icon" />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Search purchase, supplier, invoice or product..."
            aria-label="Search purchases"
          >
        </div>
      </div>

      <div v-if="errorMessage" class="error-message" role="alert">
        <Icon name="lucide:circle-exclamation-point" />
        <p>{{ errorMessage }}</p>
        <button type="button" @click="loadPurchases">Retry</button>
      </div>

      <BaseDataTable
        min-width="980px"
        :loading="loading"
        :empty="!loading && !errorMessage && purchases.length === 0"
        empty-title="No purchases found"
        empty-message="Create your first purchase to start receiving stock."
      >
        <thead>
          <tr>
            <th>Purchase</th>
            <th>Supplier</th>
            <th>Date</th>
            <th>Items</th>
            <th>Total</th>
            <th>Payment</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="purchase in purchases" :key="purchase.id">
            <td>
              <div class="purchase-number-cell">
                <strong>{{ purchase.purchaseNumber || 'Draft purchase' }}</strong>
                <small v-if="purchase.supplierInvoiceNumber">
                  Supplier ref: {{ purchase.supplierInvoiceNumber }}
                </small>
              </div>
            </td>
            <td>
              <div class="supplier-cell">
                <strong>{{ supplierName(purchase) }}</strong>
                <small v-if="purchase.supplier?.phone">
                  {{ purchase.supplier.phone }}
                </small>
              </div>
            </td>
            <td>{{ formatDate(purchase.createdAt) }}</td>
            <td>
              <span class="item-count">
                {{ purchase.items.length }}
                {{ purchase.items.length === 1 ? 'item' : 'items' }}
              </span>
            </td>
            <td class="amount-cell">
              {{ formatAmount(purchase.grandTotal, purchase.currency) }}
              {{ purchase.currency }}
            </td>
            <td>
              <span
                class="payment-badge"
                :class="`payment-${paymentState(purchase)}`"
              >
                {{ paymentStateLabel(paymentState(purchase)) }}
              </span>
            </td>
            <td>
              <span
                class="status-badge"
                :class="`status-${purchase.status}`"
              >
                <span class="status-dot" />
                {{ statusLabel(purchase.status) }}
              </span>
            </td>
            <td>
              <NuxtLink
                class="view-link"
                :to="`/purchases/${purchase.id}`"
                :aria-label="`View purchase ${purchase.purchaseNumber || 'draft'}`"
              >
                <Icon name="lucide:eye" />
                View
              </NuxtLink>
            </td>
          </tr>
        </tbody>
      </BaseDataTable>

      <BasePagination
        v-model:page="page"
        v-model:page-size="limit"
        :total-items="total"
      />
    </section>
  </div>
</template>

<style scoped lang="scss">
.purchases-view {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 22px;
}

.eyebrow {
  display: block;
  margin-bottom: 6px;
  color: #3156a3;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.heading-copy h1 {
  margin: 0;
  color: #111827;
  font-size: 29px;
  font-weight: 750;
  letter-spacing: -0.6px;
}

.heading-copy p {
  margin: 8px 0 0;
  color: #737373;
  font-size: 14px;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 9px;
}

.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 1px solid #d9dee9;
  border-radius: 9px;
  background: #fff;
  color: #475467;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #f8fafc;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.primary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 9px 16px;
  border-radius: 9px;
  background: #3156a3;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  box-shadow: 0 4px 10px rgb(49 86 163 / 20%);
  transition: background 0.16s ease, transform 0.16s ease;

  &:hover {
    background: #274886;
    transform: translateY(-1px);
  }
}

.purchase-overview {
  display: grid;
  grid-template-columns: 1fr 1fr 1.5fr;
  gap: 12px;
  margin-bottom: 18px;
}

.overview-card {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 15px 16px;
  border: 1px solid #e8ecf2;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 4px 14px rgb(16 24 40 / 3%);

  small {
    display: block;
    margin-bottom: 3px;
    color: #7b8499;
    font-size: 11px;
    font-weight: 600;
  }

  strong {
    display: flex;
    align-items: baseline;
    gap: 5px;
    color: #172033;
    font-size: 20px;
    font-weight: 750;
  }

  strong span {
    color: #8b93a5;
    font-size: 11px;
    font-weight: 600;
  }

  p {
    margin: 3px 0 0;
    color: #667085;
    font-size: 12px;
    line-height: 1.45;
  }
}

.overview-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: #f1f4fa;
  color: #3156a3;
  font-size: 18px;
}

.overview-icon-blue {
  background: #eef4ff;
  color: #2563eb;
}

.overview-value {
  font-size: 16px !important;
  line-height: 1.3;
}

.overview-icon-green {
  background: #ecfdf3;
  color: #16834b;
}

.purchases-panel {
  padding: 18px;
  border: 1px solid #e8ecf2;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 8px 30px rgb(16 24 40 / 4%);
}

.purchases-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.status-filters {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border-radius: 9px;
  background: #f4f6fa;

  button {
    padding: 7px 13px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: #667085;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      color: #3156a3;
    }

    &.active {
      background: #fff;
      color: #3156a3;
      box-shadow: 0 1px 5px rgb(16 24 40 / 10%);
    }
  }
}

.search-field {
  position: relative;
  flex: 1 1 280px;
  max-width: 430px;

  .search-icon {
    position: absolute;
    top: 50%;
    left: 12px;
    color: #98a2b3;
    font-size: 16px;
    transform: translateY(-50%);
  }

  input {
    box-sizing: border-box;
    width: 100%;
    height: 38px;
    padding: 0 12px 0 34px;
    border: 1px solid #e3e6ee;
    border-radius: 9px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;

    &:focus {
      border-color: #8da5db;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(49 86 163 / 10%);
    }
  }
}

.error-message {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 14px;
  padding: 11px 13px;
  border: 1px solid #fecdca;
  border-radius: 9px;
  background: #fef3f2;
  color: #b42318;
  font-size: 12px;

  p {
    flex: 1;
    margin: 0;
  }

  button {
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-weight: 700;
  }
}

.purchase-number-cell,
.supplier-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;

  strong {
    color: #1f2937;
    font-size: 12px;
    font-weight: 650;
  }

  small {
    color: #8b93a5;
    font-size: 11px;
  }
}

.item-count {
  color: #475467;
  font-size: 12px;
}

.amount-cell {
  color: #172033 !important;
  font-weight: 700;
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
  color: #98a2b3;
}

.view-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #3156a3;
  font-size: 12px;
  font-weight: 650;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

@media (max-width: 900px) {
  .purchase-overview {
    grid-template-columns: 1fr;
  }

  .overview-tip {
    display: none;
  }
}

@media (max-width: 640px) {
  .page-header {
    flex-direction: column;
  }

  .purchases-toolbar {
    align-items: stretch;
  }

  .search-field {
    max-width: none;
  }
}
</style>
