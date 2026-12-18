<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Sale, SaleStatus } from '~/types/sales'
import BaseDataTable from '@components/data-table/BaseDataTable.vue'
import BasePagination from '@components/data-table/BasePagination.vue'
import usePermissions from '@composables/usePermissions'

const { $saleService } = useNuxtApp()
const { business, loadBusiness } = useBusiness()
const { can } = usePermissions()

const sales = ref<Sale[]>([])
const loading = ref(false)
const errorMessage = ref('')
const page = ref(1)
const limit = ref(10)
const total = ref(0)
const statusFilter = ref<'all' | SaleStatus>('all')
const searchQuery = ref('')
let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined

let requestId = 0

const businessId = computed(() => business.value?.id ?? '')

const statusOptions = [
  { label: 'All', value: 'all' },
  { label: 'Draft', value: 'draft' },
  { label: 'Completed', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' },
] as const

async function loadSales() {
  if (!businessId.value) {
    sales.value = []
    return
  }

  const currentRequestId = ++requestId
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $saleService.getSales(businessId.value, {
      page: page.value,
      limit: limit.value,
      search: searchQuery.value.trim() || undefined,
      ...(statusFilter.value !== 'all'
        ? { status: statusFilter.value }
        : {}),
    })

    if (currentRequestId !== requestId) return

    sales.value = result.items
    total.value = result.pagination.total
  } catch (error) {
    if (currentRequestId !== requestId) return

    sales.value = []
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Unable to load sales.'
  } finally {
    if (currentRequestId === requestId) {
      loading.value = false
    }
  }
}

function changeStatus(status: 'all' | SaleStatus) {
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

function formatAmount(amount: string, currency: Sale['currency']) {
  const value = Number(amount)

  if (!Number.isFinite(value)) return amount

  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: currency === 'USD' ? 2 : 0,
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(value)
}

function customerName(sale: Sale) {
  return sale.customer?.companyName
    || sale.customer?.name
    || sale.customer?.contactPerson
    || 'Walk-in customer'
}

function statusLabel(status: SaleStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

watch([page, limit, statusFilter, businessId], () => {
  void loadSales()
})

watch(searchQuery, () => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
  }

  searchDebounceTimer = setTimeout(() => {
    if (page.value !== 1) {
      page.value = 1
    } else {
      void loadSales()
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
  await loadSales()
})
</script>

<template>
  <div class="sales-view">
    <header class="page-header">
      <div>
        <h1>Sales</h1>
        <p>Manage sales, payments, and customer transactions.</p>
      </div>

      <div class="header-actions">
        <button
          type="button"
          class="secondary-button"
          :disabled="loading"
          @click="loadSales"
        >
          <Icon name="lucide:refresh-cw" />
          Refresh
        </button>

        <NuxtLink v-if="can('sales.create')" to="/sales/new" class="primary-button">
          <Icon name="lucide:plus" />
          New Sale
        </NuxtLink>
      </div>
    </header>

    <section class="sales-panel">
      <div class="sales-toolbar">
        <div class="status-filters" role="group" aria-label="Filter sales by status">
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

        <div class="sales-search">
          <Icon name="lucide:search" class="sales-search-icon" />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Search invoice, customer, phone, product..."
            aria-label="Search sales"
          >
        </div>
      </div>

      <div v-if="errorMessage" class="error-message" role="alert">
        <p>{{ errorMessage }}</p>
        <button type="button" @click="loadSales">Retry</button>
      </div>

      <BaseDataTable
        min-width="900px"
        :loading="loading"
        :empty="!loading && !errorMessage && sales.length === 0"
        empty-title="No sales found"
        empty-message="Sales transactions will appear here when they are created."
      >
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Customer</th>
            <th>Date</th>
            <th>Items</th>
            <th>Total</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="sale in sales" :key="sale.id">
            <td class="invoice-cell">
              {{ sale.invoiceNumber || 'Draft' }}
            </td>
            <td>{{ customerName(sale) }}</td>
            <td>{{ formatDate(sale.createdAt) }}</td>
            <td>{{ sale.items.length }}</td>
            <td class="amount-cell">
              {{ formatAmount(sale.grandTotal, sale.currency) }} {{ sale.currency }}
            </td>
            <td>
              <span class="status-badge" :class="`status-${sale.status}`">
                <span class="status-dot" />
                {{ statusLabel(sale.status) }}
              </span>
            </td>
            <td>
              <div class="row-actions">
                <NuxtLink
                  class="icon-action view-action"
                  :to="`/sales/${sale.id}`"
                  title="View sale"
                  aria-label="View sale"
                >
                  <Icon name="lucide:eye" />
                </NuxtLink>
              </div>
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
.sales-view {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;

  h1 {
    margin: 0;
    color: #111827;
    font-size: 24px;
    font-weight: 600;
  }

  p {
    margin: 8px 0 0;
    color: #737373;
    font-size: 14px;
  }
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.primary-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 9px 16px;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.primary-button {
  border: 1px solid #2563eb;
  background: #2563eb;
  color: #fff;

  &:hover {
    background: #1d4ed8;
  }
}

.secondary-button {
  border: 1px solid #d1d5db;
  background: #fff;
  color: #374151;

  &:hover:not(:disabled) {
    background: #f9fafb;
  }
}

.error-message {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
  padding: 12px 14px;
  border: 1px solid #fecaca;
  border-radius: 7px;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 13px;

  p {
    margin: 0;
  }

  button {
    padding: 6px 10px;
    border: 1px solid #fecaca;
    border-radius: 5px;
    background: #fff;
    color: #b91c1c;
    cursor: pointer;
  }
}

.sales-panel {
  width: 100%;
  padding: 20px;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
}

.sales-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 18px;
  padding: 16px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
}

.status-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  button {
    min-height: 36px;
    padding: 7px 12px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    background: #fff;
    color: #4b5563;
    font-size: 12px;
    cursor: pointer;

    &:hover:not(.active) {
      background: #f9fafb;
    }

    &.active {
      border-color: #2563eb;
      background: #2563eb;
      color: #fff;
    }
  }
}

.sales-search {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 260px;
  min-width: 220px;
  max-width: 380px;
  min-height: 40px;
  padding: 0 11px;
  gap: 9px;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  color: #737373;

  &:focus-within {
    border-color: #93c5fd;
    box-shadow: 0 0 0 3px rgb(37 99 235 / 8%);
  }

  input {
    flex: 1;
    width: 100%;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    color: #111827;
    font: inherit;
    font-size: 13px;

    &::placeholder {
      color: #9ca3af;
    }
  }
}

.invoice-cell {
  color: #1f2937;
  font-weight: 600;
}

.amount-cell {
  color: #1f2937;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 500;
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
  background: #dcfce7;
  color: #15803d;
}

.status-cancelled {
  background: #fef2f2;
  color: #b91c1c;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 7px;
}

.icon-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid #e2e8f0;
  border-radius: 7px;
  background: #fff;
  color: #64748b;
  font-size: 15px;
  text-decoration: none;
  cursor: pointer;
}

.view-action:hover {
  border-color: #bfdbfe;
  background: #eff6ff;
  color: #2563eb;
}

@media (max-width: 768px) {
  .page-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .header-actions {
    width: 100%;
  }

  .sales-panel {
    padding: 14px;
  }

  .sales-toolbar {
    align-items: stretch;
  }

  .sales-search {
    max-width: none;
  }
}
</style>
\n
