<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ReportCurrency, ReportResponse } from '~/types/reports'
import ReportTrendChart from '@components/reports/ReportTrendChart.vue'
import { getApiErrorMessage } from '@utils/api-error'

type ReportTab = 'overview' | 'sales' | 'purchases' | 'inventory'

const { $reportService } = useNuxtApp()
const { business, loadBusiness } = useBusiness()

const report = ref<ReportResponse | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const currency = ref<ReportCurrency>('USD')
const activeTab = ref<ReportTab>('overview')
const selectedPreset = ref('30d')

const today = new Date()
const todayKey = toDateKey(today)

const fromDate = ref(addDays(todayKey, -29))
const toDate = ref(todayKey)

let requestId = 0
let loadDebounce: ReturnType<typeof setTimeout> | undefined

const businessId = computed(() => business.value?.id ?? '')
const reportCurrency = computed(() => report.value?.range.currency ?? currency.value)

const tabs: { id: ReportTab; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', icon: 'lucide:layout-dashboard' },
  { id: 'sales', label: 'Sales', icon: 'lucide:shopping-cart' },
  { id: 'purchases', label: 'Purchases', icon: 'lucide:shopping-bag' },
  { id: 'inventory', label: 'Inventory', icon: 'lucide:warehouse' },
]

const presets = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: 'month', label: 'This month' },
  { id: 'year', label: 'This year' },
]

const rangeLabel = computed(() => {
  if (fromDate.value === toDate.value) return formatLongDate(fromDate.value)

  return `${formatLongDate(fromDate.value)} – ${formatLongDate(toDate.value)}`
})

const dailySalesRows = computed(() =>
  (report.value?.trend ?? [])
    .filter(day => day.salesOrders > 0)
    .slice()
    .reverse(),
)

const dailyPurchaseRows = computed(() =>
  (report.value?.trend ?? [])
    .filter(day => day.purchaseOrders > 0)
    .slice()
    .reverse(),
)

const paymentTotal = computed(() =>
  (report.value?.paymentMethods ?? []).reduce(
    (sum, method) => sum + method.amount,
    0,
  ),
)

const purchasePaymentPercent = computed(() => {
  if (!report.value) return 0

  const total = report.value.purchases.total
  if (total <= 0) return 0

  return Math.min(100, Math.round((report.value.purchases.paid / total) * 100))
})

const inventoryMarginValue = computed(() => {
  if (!report.value) return 0
  return Math.max(
    report.value.inventory.retailValue - report.value.inventory.costValue,
    0,
  )
})

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function toDateKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function addDays(dateKey: string, days: number) {
  const [yearPart = '0', monthPart = '1', dayPart = '1'] = dateKey.split('-')
  const date = new Date(
    Date.UTC(Number(yearPart), Number(monthPart) - 1, Number(dayPart)),
  )
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function formatLongDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function formatDay(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function formatDateTime(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatNumber(value: number, decimals: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}

function money(value: number) {
  return `${formatNumber(value, reportCurrency.value === 'USD' ? 2 : 0)} ${reportCurrency.value}`
}

function percent(value: number) {
  return `${formatNumber(value, 1)}%`
}

function methodLabel(method: string) {
  const labels: Record<string, string> = {
    cash: 'Cash',
    bank_transfer: 'Bank Transfer',
    other: 'Other',
    payway: 'ABA PayWay / KHQR',
  }

  return labels[method] || method
}

function paymentShare(amount: number) {
  if (paymentTotal.value <= 0) return 0
  return Math.round((amount / paymentTotal.value) * 1000) / 10
}

function paymentShareLabel(amount: number) {
  const share = paymentShare(amount)
  if (amount > 0 && share < 1) return '<1%'
  return `${share}%`
}

function countLabel(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`
}

function changePreset(id: string) {
  const end = toDateKey(new Date())
  let start = end

  if (id === '7d') start = addDays(end, -6)
  else if (id === '30d') start = addDays(end, -29)
  else if (id === 'month') start = `${end.slice(0, 7)}-01`
  else if (id === 'year') start = `${end.slice(0, 4)}-01-01`

  selectedPreset.value = id

  if (fromDate.value === start && toDate.value === end) {
    void loadReport()
    return
  }

  fromDate.value = start
  toDate.value = end
}

function scheduleLoad() {
  if (loadDebounce) clearTimeout(loadDebounce)

  loadDebounce = setTimeout(() => {
    void loadReport()
  }, 220)
}

async function loadReport() {
  if (!businessId.value) return

  if (!fromDate.value || !toDate.value) {
    errorMessage.value = 'Select both a start and end date.'
    return
  }

  if (fromDate.value > toDate.value) {
    errorMessage.value = 'The start date cannot be after the end date.'
    return
  }

  const currentRequestId = ++requestId
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $reportService.getReport({
      from: fromDate.value,
      to: toDate.value,
      currency: currency.value,
    })

    if (currentRequestId !== requestId) return
    report.value = result
  } catch (error) {
    if (currentRequestId !== requestId) return

    report.value = null
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load the report. Please try again.',
    )
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

watch([fromDate, toDate, currency], () => {
  scheduleLoad()
})

onMounted(async () => {
  await loadBusiness()
  await loadReport()
})

onBeforeUnmount(() => {
  if (loadDebounce) clearTimeout(loadDebounce)
})
</script>

<template>
  <div class="reports-view">
    <header class="page-heading">
      <div>
        <span class="eyebrow">Business intelligence</span>
        <h1>Reports</h1>
        <p>Understand sales, purchases, profit, and inventory at a glance.</p>
      </div>

      <button
        type="button"
        class="refresh-button"
        :disabled="loading"
        @click="loadReport"
      >
        <Icon
          name="lucide:refresh-cw"
          :class="{ spinning: loading }"
        />
        {{ loading ? 'Refreshing...' : 'Refresh' }}
      </button>
    </header>

    <section class="filter-card">
      <div class="preset-row" role="group" aria-label="Quick date ranges">
        <button
          v-for="preset in presets"
          :key="preset.id"
          type="button"
          :class="{ active: selectedPreset === preset.id }"
          @click="changePreset(preset.id)"
        >
          {{ preset.label }}
        </button>
      </div>

      <div class="filter-fields">
        <label class="date-field">
          <span>From</span>
          <input
            v-model="fromDate"
            type="date"
            :max="toDate"
            aria-label="Report start date"
            @change="selectedPreset = 'custom'"
          >
        </label>

        <label class="date-field">
          <span>To</span>
          <input
            v-model="toDate"
            type="date"
            :min="fromDate"
            aria-label="Report end date"
            @change="selectedPreset = 'custom'"
          >
        </label>

        <div class="currency-switch" role="group" aria-label="Report currency">
          <button
            type="button"
            :class="{ active: currency === 'USD' }"
            @click="currency = 'USD'"
          >
            USD
          </button>
          <button
            type="button"
            :class="{ active: currency === 'KHR' }"
            @click="currency = 'KHR'"
          >
            KHR
          </button>
        </div>
      </div>

      <div class="filter-summary">
        <Icon name="lucide:calendar-days" />
        <span>{{ rangeLabel }}</span>
        <span v-if="report" class="timezone">
          · {{ report.range.timezone.replace('_', ' ') }}
        </span>
      </div>
    </section>

    <div v-if="loading && !report" class="page-state" role="status">
      <span class="loader"></span>
      <p>Loading your report...</p>
    </div>

    <div
      v-else-if="errorMessage && !report"
      class="page-state error-state"
      role="alert"
    >
      <Icon name="lucide:triangle-exclamation-point" />
      <h2>Unable to load report</h2>
      <p>{{ errorMessage }}</p>
      <button type="button" class="secondary-button" @click="loadReport">
        Try again
      </button>
    </div>

    <template v-else-if="report">
      <div v-if="errorMessage" class="error-banner" role="alert">
        <Icon name="lucide:triangle-exclamation-point" />
        <span>{{ errorMessage }}</span>
        <button type="button" @click="errorMessage = ''">×</button>
      </div>

      <nav class="report-tabs" role="tablist" aria-label="Report sections">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :class="{ active: activeTab === tab.id }"
          @click="activeTab = tab.id"
        >
          <Icon :name="tab.icon" />
          {{ tab.label }}
        </button>
      </nav>

      <div v-if="activeTab === 'overview'" class="tab-panel" role="tabpanel">
        <section class="metric-grid">
          <article class="metric-card">
            <span class="metric-icon metric-blue">
              <Icon name="lucide:receipt-text" />
            </span>
            <p class="metric-label">Net sales</p>
            <strong class="metric-value">{{ money(report.sales.netRevenue) }}</strong>
            <p class="metric-meta">
              {{ countLabel(report.sales.orders, 'order') }} · {{ report.sales.itemsSold }} items sold
            </p>
          </article>

          <article class="metric-card">
            <span class="metric-icon metric-green">
              <Icon name="lucide:trending-up" />
            </span>
            <p class="metric-label">Estimated gross profit</p>
            <strong class="metric-value">{{ money(report.sales.estimatedGrossProfit) }}</strong>
            <p class="metric-meta">
              <span
                class="margin-badge"
                :class="{ negative: report.sales.estimatedGrossProfit < 0 }"
              >
                {{ percent(report.sales.estimatedMarginPercent) }} margin
              </span>
              · est. COGS {{ money(report.sales.estimatedCostOfGoods) }}
            </p>
          </article>

          <article class="metric-card">
            <span class="metric-icon metric-orange">
              <Icon name="lucide:shopping-bag" />
            </span>
            <p class="metric-label">Purchases</p>
            <strong class="metric-value">{{ money(report.purchases.total) }}</strong>
            <p class="metric-meta">
              {{ countLabel(report.purchases.orders, 'order') }} · {{ report.purchases.units }} units
            </p>
          </article>

          <article class="metric-card">
            <span class="metric-icon metric-purple">
              <Icon name="lucide:warehouse" />
            </span>
            <p class="metric-label">Inventory cost value</p>
            <strong class="metric-value">{{ money(report.inventory.costValue) }}</strong>
            <p class="metric-meta">
              {{ report.inventory.units }} units · {{ countLabel(report.inventory.itemCount, 'stock line') }}
            </p>
          </article>
        </section>

        <section class="card chart-card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Performance</span>
              <h2>Sales &amp; purchases</h2>
              <p>{{ rangeLabel }} · amounts in {{ report.range.currency }}</p>
            </div>
            <span class="currency-chip">{{ report.range.currency }}</span>
          </div>

          <ReportTrendChart
            :points="report.trend"
            :currency="report.range.currency"
          />

          <p class="chart-note">
            Completed sales and received purchases only. Trend is grouped by
            business timezone ({{ report.range.timezone }}).
          </p>
        </section>

        <div class="split-grid">
          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Collections</span>
                <h2>Payment methods</h2>
              </div>
            </div>

            <div
              v-if="!report.paymentMethods.length"
              class="empty-inline"
            >
              <Icon name="lucide:wallet" />
              <p>No customer payments recorded in this period.</p>
            </div>

            <div v-else class="payment-breakdown">
              <div
                v-for="method in report.paymentMethods"
                :key="method.method"
                class="payment-row"
              >
                <div class="payment-row-top">
                  <span class="method-name">{{ methodLabel(method.method) }}</span>
                  <strong>{{ money(method.amount) }}</strong>
                </div>
                <div class="bar-track">
                  <span :style="{ width: `${paymentShare(method.amount)}%` }" />
                </div>
                <p>
                  {{ method.count }}
                  {{ method.count === 1 ? 'payment' : 'payments' }}
                  · {{ paymentShareLabel(method.amount) }} of collected
                </p>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Best sellers</span>
                <h2>Top products</h2>
              </div>
            </div>

            <div v-if="!report.topProducts.length" class="empty-inline">
              <Icon name="lucide:package" />
              <p>No products sold in this period.</p>
            </div>

            <div v-else class="rank-list">
              <div
                v-for="(product, index) in report.topProducts"
                :key="`${product.productId}:${product.variantId || 'standard'}`"
                class="rank-row"
              >
                <span class="rank-number">{{ index + 1 }}</span>
                <div class="rank-copy">
                  <strong>{{ product.name }}</strong>
                  <small>
                    {{ product.variantName || product.sku || 'Standard product' }}
                  </small>
                </div>
                <div class="rank-value">
                  <strong>{{ money(product.revenue) }}</strong>
                  <small>{{ product.quantitySold }} sold</small>
                </div>
              </div>
            </div>
          </section>
        </div>

        <p class="report-note">
          <Icon name="lucide:lightbulb" />
          Estimated profit uses current product cost prices and the current
          exchange rate. It is a guide, not an accounting-grade figure.
        </p>
      </div>

      <div v-else-if="activeTab === 'sales'" class="tab-panel" role="tabpanel">
        <section class="metric-grid">
          <article class="metric-card">
            <p class="metric-label">Gross sales</p>
            <strong class="metric-value">{{ money(report.sales.grossRevenue) }}</strong>
            <p class="metric-meta">{{ report.sales.orders }} completed sales</p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Refunds</p>
            <strong class="metric-value">{{ money(report.sales.refunds) }}</strong>
            <p class="metric-meta">Recorded on completed sales</p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Collected</p>
            <strong class="metric-value">{{ money(report.sales.collected) }}</strong>
            <p class="metric-meta">
              Outstanding {{ money(report.sales.outstanding) }}
            </p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Average sale</p>
            <strong class="metric-value">{{ money(report.sales.averageOrderValue) }}</strong>
            <p class="metric-meta">
              {{ report.sales.itemsSold }} items sold
            </p>
          </article>
        </section>

        <div class="split-grid">
          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Daily detail</span>
                <h2>Sales by day</h2>
              </div>
              <span class="muted-count">{{ dailySalesRows.length }} active days</span>
            </div>

            <div v-if="!dailySalesRows.length" class="empty-inline">
              <Icon name="lucide:shopping-cart" />
              <p>No completed sales in this period.</p>
            </div>

            <div v-else class="table-scroll tall">
              <table class="report-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Orders</th>
                    <th>Items</th>
                    <th>Sales</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="day in dailySalesRows" :key="day.date">
                    <td>{{ formatDay(day.date) }}</td>
                    <td>{{ day.salesOrders }}</td>
                    <td>{{ day.salesItems }}</td>
                    <td class="table-money">{{ money(day.sales) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Customers</span>
                <h2>Top customers</h2>
              </div>
            </div>

            <div v-if="!report.topCustomers.length" class="empty-inline">
              <Icon name="lucide:users" />
              <p>No customer sales in this period.</p>
            </div>

            <div v-else class="rank-list">
              <div
                v-for="(customer, index) in report.topCustomers"
                :key="customer.customerId || 'walk-in'"
                class="rank-row"
              >
                <span class="rank-number">{{ index + 1 }}</span>
                <div class="rank-copy">
                  <strong>{{ customer.name }}</strong>
                  <small>{{ customer.orders }} {{ customer.orders === 1 ? 'order' : 'orders' }}</small>
                </div>
                <div class="rank-value">
                  <strong>{{ money(customer.revenue) }}</strong>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div v-else-if="activeTab === 'purchases'" class="tab-panel" role="tabpanel">
        <section class="metric-grid">
          <article class="metric-card">
            <p class="metric-label">Total purchases</p>
            <strong class="metric-value">{{ money(report.purchases.total) }}</strong>
            <p class="metric-meta">
              {{ report.purchases.orders }} received orders
            </p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Paid</p>
            <strong class="metric-value">{{ money(report.purchases.paid) }}</strong>
            <p class="metric-meta">{{ purchasePaymentPercent }}% of purchases</p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Outstanding</p>
            <strong class="metric-value">{{ money(report.purchases.outstanding) }}</strong>
            <p class="metric-meta">Still to pay suppliers</p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Average purchase</p>
            <strong class="metric-value">{{ money(report.purchases.averageOrderValue) }}</strong>
            <p class="metric-meta">{{ report.purchases.units }} units received</p>
          </article>
        </section>

        <section class="card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Supplier payments</span>
              <h2>Payment progress</h2>
            </div>
            <span class="muted-count">{{ purchasePaymentPercent }}% paid</span>
          </div>

          <div class="purchase-progress-track">
            <span :style="{ width: `${purchasePaymentPercent}%` }" />
          </div>

          <div class="purchase-progress-values">
            <span><small>Paid</small>{{ money(report.purchases.paid) }}</span>
            <span><small>Outstanding</small>{{ money(report.purchases.outstanding) }}</span>
            <span><small>Total</small>{{ money(report.purchases.total) }}</span>
          </div>
        </section>

        <div class="split-grid">
          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Suppliers</span>
                <h2>Top suppliers</h2>
              </div>
            </div>

            <div v-if="!report.topSuppliers.length" class="empty-inline">
              <Icon name="lucide:truck" />
              <p>No received purchases in this period.</p>
            </div>

            <div v-else class="supplier-list">
              <div
                v-for="(supplier, index) in report.topSuppliers"
                :key="supplier.supplierName"
                class="supplier-row"
              >
                <span class="rank-number">{{ index + 1 }}</span>
                <div class="rank-copy">
                  <strong>{{ supplier.supplierName }}</strong>
                  <small>
                    {{ supplier.orders }} {{ supplier.orders === 1 ? 'purchase' : 'purchases' }}
                    · paid {{ money(supplier.paid) }}
                  </small>
                </div>
                <div class="rank-value">
                  <strong>{{ money(supplier.total) }}</strong>
                </div>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-heading">
              <div>
                <span class="card-eyebrow">Daily detail</span>
                <h2>Purchases by day</h2>
              </div>
              <span class="muted-count">{{ dailyPurchaseRows.length }} active days</span>
            </div>

            <div v-if="!dailyPurchaseRows.length" class="empty-inline">
              <Icon name="lucide:shopping-bag" />
              <p>No received purchases in this period.</p>
            </div>

            <div v-else class="table-scroll tall">
              <table class="report-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Orders</th>
                    <th>Units</th>
                    <th>Purchases</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="day in dailyPurchaseRows" :key="day.date">
                    <td>{{ formatDay(day.date) }}</td>
                    <td>{{ day.purchaseOrders }}</td>
                    <td>{{ day.purchaseItems }}</td>
                    <td class="table-money">{{ money(day.purchases) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      <div v-else class="tab-panel" role="tabpanel">
        <section class="metric-grid">
          <article class="metric-card">
            <p class="metric-label">Inventory cost value</p>
            <strong class="metric-value">{{ money(report.inventory.costValue) }}</strong>
            <p class="metric-meta">Current stock at cost</p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Retail value</p>
            <strong class="metric-value">{{ money(report.inventory.retailValue) }}</strong>
            <p class="metric-meta">Current stock at selling price</p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Potential gross margin</p>
            <strong class="metric-value">{{ money(inventoryMarginValue) }}</strong>
            <p class="metric-meta">Retail value − cost value</p>
          </article>

          <article class="metric-card">
            <p class="metric-label">Low stock items</p>
            <strong class="metric-value">{{ report.inventory.lowStockCount }}</strong>
            <p class="metric-meta">
              {{ report.inventory.outOfStockCount }} out of stock
            </p>
          </article>
        </section>

        <section class="card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Stock snapshot</span>
              <h2>Low stock items</h2>
              <p>Current stock levels — not filtered by the report date range.</p>
            </div>
            <span class="muted-count">
              {{ report.inventory.units }} units · {{ report.inventory.itemCount }} stock lines
            </span>
          </div>

          <div v-if="!report.lowStock.length" class="healthy-state">
            <span class="healthy-icon"><Icon name="lucide:circle-check" /></span>
            <div>
              <strong>Stock levels look healthy</strong>
              <p>No items are at or below their minimum stock level.</p>
            </div>
          </div>

          <div v-else class="table-scroll">
            <table class="report-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>On hand</th>
                  <th>Minimum</th>
                  <th>Cost</th>
                  <th>Retail</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in report.lowStock"
                  :key="`${item.productId}:${item.variantId || 'standard'}`"
                >
                  <td>
                    <strong>{{ item.name }}</strong>
                    <small v-if="item.variantName">{{ item.variantName }}</small>
                  </td>
                  <td>{{ item.sku || '—' }}</td>
                  <td>
                    <span
                      class="stock-pill"
                      :class="{ 'stock-out': item.quantityOnHand === 0 }"
                    >
                      {{ item.quantityOnHand }}
                    </span>
                  </td>
                  <td>{{ item.minimumStock }}</td>
                  <td>{{ money(item.costPrice) }}</td>
                  <td class="table-money">{{ money(item.sellingPrice) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <p class="report-note">
          <Icon name="lucide:lightbulb" />
          Inventory values use current product and variant cost/selling prices
          in {{ report.range.currency }}.
        </p>
      </div>

      <footer class="report-footer">
        <span>
          Generated {{ formatDateTime(report.generatedAt) }}
          · {{ report.range.timezone }}
        </span>
        <span>Completed sales and received purchases only</span>
      </footer>
    </template>
  </div>
</template>

<style scoped lang="scss">
.reports-view {
  width: 100%;
  max-width: 1540px;
  margin: 0 auto;
  padding-bottom: 24px;
}

.page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 20px;

  h1 {
    margin: 5px 0 5px;
    color: #172033;
    font-size: 29px;
    font-weight: 750;
    letter-spacing: -0.6px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 13px;
  }
}

.eyebrow {
  display: block;
  color: #2f5bff;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.refresh-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 9px 15px;
  border: 1px solid #d9dee9;
  border-radius: 9px;
  background: #fff;
  color: #475467;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #f8fafc;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.spinning {
  animation: spin 0.8s linear infinite;
}

.filter-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 13px;
  margin-bottom: 17px;
  border: 1px solid #e8ecf2;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 4px 16px rgb(16 24 40 / 3%);
}

.preset-row {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border-radius: 9px;
  background: #f4f6fa;

  button {
    padding: 7px 11px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: #667085;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
    cursor: pointer;

    &:hover {
      color: #2f5bff;
    }

    &.active {
      background: #fff;
      color: #2f5bff;
      box-shadow: 0 1px 5px rgb(16 24 40 / 10%);
    }
  }
}

.filter-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 9px;
  margin-left: auto;
}

.date-field {
  display: flex;
  flex-direction: column;
  gap: 4px;

  span {
    color: #98a2b3;
    font-size: 10px;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  input {
    box-sizing: border-box;
    height: 34px;
    padding: 0 8px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;
  }
}

.currency-switch {
  display: inline-flex;
  padding: 3px;
  border: 1px solid #e3e6ee;
  border-radius: 8px;
  background: #f8fafc;

  button {
    min-width: 45px;
    padding: 6px 9px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #667085;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;

    &.active {
      background: #2f5bff;
      color: #fff;
    }
  }
}

.filter-summary {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  padding-top: 10px;
  border-top: 1px solid #eef0f4;
  color: #667085;
  font-size: 11px;

  .timezone {
    color: #98a2b3;
  }
}

.page-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 280px;
  padding: 30px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  color: #667085;
  text-align: center;

  p {
    margin: 0;
  }

  h2 {
    margin: 0;
    color: #172033;
    font-size: 16px;
  }
}

.error-state {
  > .iconify {
    color: #b42318;
    font-size: 30px;
  }
}

.loader {
  width: 29px;
  height: 29px;
  border: 3px solid #e0e5ed;
  border-top-color: #2f5bff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.error-banner {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 12px;
  padding: 10px 13px;
  border: 1px solid #fecdca;
  border-radius: 9px;
  background: #fef3f2;
  color: #b42318;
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

.report-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 15px;
  padding-bottom: 2px;
  border-bottom: 1px solid #e8ecf2;

  button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 9px 14px 11px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: #7b8499;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
    cursor: pointer;

    &:hover {
      color: #2f5bff;
    }

    &.active {
      border-bottom-color: #2f5bff;
      color: #2f5bff;
    }
  }
}

.tab-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 13px;
}

.metric-card {
  min-width: 0;
  padding: 15px 16px;
  border: 1px solid #e8ecf2;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 4px 14px rgb(16 24 40 / 3%);
}

.metric-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 33px;
  height: 33px;
  margin-bottom: 11px;
  border-radius: 9px;
  font-size: 17px;
}

.metric-blue {
  background: #eff5ff;
  color: #2f5bff;
}

.metric-green {
  background: #ecfdf3;
  color: #027a48;
}

.metric-orange {
  background: #fff7ed;
  color: #c2410c;
}

.metric-purple {
  background: #f4f0ff;
  color: #6c52d9;
}

.metric-label {
  margin: 0;
  color: #7b8499;
  font-size: 11px;
  font-weight: 650;
}

.metric-value {
  display: block;
  margin: 4px 0 5px;
  color: #172033;
  font-size: 21px;
  font-weight: 750;
  letter-spacing: -0.35px;
}

.metric-meta {
  margin: 0;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.5;
}

.margin-badge {
  color: #027a48;
  font-weight: 700;

  &.negative {
    color: #b42318;
  }
}

.card {
  min-width: 0;
  padding: 17px 18px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 4px 16px rgb(16 24 40 / 3%);
}

.card-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 13px;

  h2 {
    margin: 3px 0 0;
    color: #172033;
    font-size: 16px;
    font-weight: 700;
  }

  p {
    margin: 5px 0 0;
    color: #98a2b3;
    font-size: 10px;
    line-height: 1.5;
  }
}

.card-eyebrow {
  color: #98a2b3;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.currency-chip {
  padding: 5px 8px;
  border-radius: 6px;
  background: #f1f4fa;
  color: #2f5bff;
  font-size: 10px;
  font-weight: 750;
}

.chart-card {
  padding-bottom: 14px;
}

.chart-note {
  margin: 8px 0 0;
  color: #98a2b3;
  font-size: 10px;
}

.split-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}

.empty-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 80px;
  color: #98a2b3;
  font-size: 11px;

  p {
    margin: 0;
  }
}

.method-name {
  color: #344054;
  font-size: 12px;
  font-weight: 700;
}

.payment-breakdown {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.payment-row-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 5px;

  strong {
    color: #172033;
    font-size: 12px;
  }
}

.bar-track,
.purchase-progress-track {
  height: 7px;
  overflow: hidden;
  border-radius: 20px;
  background: #eef1f6;

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: #2f5bff;
  }
}

.payment-row p {
  margin: 5px 0 0;
  color: #98a2b3;
  font-size: 10px;
}

.rank-list,
.supplier-list {
  display: flex;
  flex-direction: column;
}

.rank-row,
.supplier-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 0;
  border-bottom: 1px solid #f0f2f6;

  &:last-child {
    border-bottom: 0;
  }
}

.rank-number {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 23px;
  height: 23px;
  border-radius: 7px;
  background: #f1f4fa;
  color: #667085;
  font-size: 10px;
  font-weight: 700;
}

.rank-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    color: #344054;
    font-size: 12px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    overflow: hidden;
    color: #98a2b3;
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.rank-value {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;

  strong {
    color: #172033;
    font-size: 12px;
  }

  small {
    color: #98a2b3;
    font-size: 10px;
  }
}

.report-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  color: #8b93a5;
  font-size: 10px;
  line-height: 1.55;
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid #eef0f4;
  border-radius: 9px;

  &.tall {
    max-height: 380px;
    overflow-y: auto;
  }
}

.report-table {
  width: 100%;
  min-width: 430px;
  border-collapse: collapse;

  th,
  td {
    padding: 9px 11px;
    border-bottom: 1px solid #f1f4f8;
    text-align: left;
    font-size: 11px;
    white-space: nowrap;
  }

  th {
    background: #f8fafc;
    color: #8b93a5;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  td {
    color: #475467;
  }

  tbody tr:last-child td {
    border-bottom: 0;
  }

  td strong {
    display: block;
    color: #344054;
    font-size: 11px;
    font-weight: 650;
  }

  td small {
    display: block;
    margin-top: 2px;
    color: #98a2b3;
    font-size: 9px;
  }
}

.table-money {
  color: #172033 !important;
  font-weight: 700;
}

.purchase-progress-track {
  height: 9px;
  margin-top: 5px;

  span {
    background: #16834b;
  }
}

.purchase-progress-values {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 11px;

  span {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: #344054;
    font-size: 12px;
    font-weight: 700;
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

.muted-count {
  color: #98a2b3;
  font-size: 10px;
}

.healthy-state {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px;
  border: 1px solid #b7ebcd;
  border-radius: 10px;
  background: #f0fdf6;

  strong {
    display: block;
    color: #027a48;
    font-size: 12px;
  }

  p {
    margin: 3px 0 0;
    color: #4b8065;
    font-size: 11px;
  }
}

.healthy-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #ecfdf3;
  color: #027a48;
  font-size: 19px;
}

.stock-pill {
  display: inline-block;
  min-width: 27px;
  padding: 3px 8px;
  border-radius: 20px;
  background: #fff7ed;
  color: #c2410c;
  font-weight: 700;
  text-align: center;

  &.stock-out {
    background: #fef2f2;
    color: #b91c1c;
  }
}

.report-footer {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid #e8ecf2;
  color: #98a2b3;
  font-size: 10px;
}

@media (max-width: 1000px) {
  .metric-grid,
  .split-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .split-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .page-heading {
    flex-direction: column;
  }

  .filter-fields {
    align-items: stretch;
    flex-wrap: wrap;
    margin-left: 0;
  }

  .date-field {
    flex: 1 1 140px;
  }

  .metric-grid {
    grid-template-columns: 1fr;
  }

  .report-footer {
    flex-direction: column;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
