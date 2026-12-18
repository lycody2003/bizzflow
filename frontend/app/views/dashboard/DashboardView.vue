<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import useAuthStore from '@stores/auth.store'
import usePermissions from '@composables/usePermissions'
import ReportTrendChart from '@components/reports/ReportTrendChart.vue'
import type {
  DashboardActivity,
  DashboardComparisonMetric,
  DashboardCurrency,
  DashboardOverview,
} from '~/types/dashboard'
import type { ReportTopProduct, ReportLowStockItem } from '~/types/reports'
import { getApiErrorMessage } from '@utils/api-error'

type RangePreset = '7d' | '30d' | '90d' | 'month' | 'year'

interface ComparisonView {
  label: string
  tone: 'positive' | 'negative' | 'flat' | 'new'
  icon: string | null
  title: string
}

interface PrimaryMetric {
  id: string
  label: string
  value: string
  icon: string
  tone: string
  comparison: ComparisonView
  meta: string
}

interface OperationMetric {
  id: string
  label: string
  value: string
  icon: string
  tone: string
  meta: string
}

interface QuickAction {
  label: string
  to: string
  icon: string
}

const authStore = useAuthStore()
const { can, isOwner } = usePermissions()
const { $dashboardService } = useNuxtApp()

const report = ref<DashboardOverview | null>(null)
const loading = ref(true)
const errorMessage = ref('')
const currency = ref<DashboardCurrency>('USD')
const selectedPreset = ref<RangePreset>('30d')

const presets: { id: RangePreset; label: string }[] = [
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: '90d', label: '90 days' },
  { id: 'month', label: 'This month' },
  { id: 'year', label: 'This year' },
]

const todayKey = toDateKey(new Date())
const initialRange = getPresetRange('30d')

const fromDate = ref(initialRange.from)
const toDate = ref(initialRange.to)

let requestId = 0
let loadDebounce: ReturnType<typeof setTimeout> | undefined

const user = computed(() => authStore.user.value)
const firstName = computed(() => user.value?.firstName || 'there')
const businessName = computed(
  () => user.value?.business?.name || 'your business',
)
const roleLabel = computed(() => {
  if (isOwner.value) return 'Owner'
  return user.value?.role?.name || 'Staff'
})

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
})

const currentDateLabel = computed(() =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date()),
)

const periodLabel = computed(() => formatRangeLabel(fromDate.value, toDate.value))
const rangeDayCount = computed(() => {
  const milliseconds =
    Date.parse(`${toDate.value}T00:00:00.000Z`) -
    Date.parse(`${fromDate.value}T00:00:00.000Z`)
  return Math.round(milliseconds / 86_400_000) + 1
})

const reportCurrency = computed(
  () => report.value?.range.currency ?? currency.value,
)

const quickActions = computed<QuickAction[]>(() => {
  const actions: QuickAction[] = []

  if (can('sales.create')) {
    actions.push({
      label: 'New Sale',
      to: '/sales/new',
      icon: 'lucide:shopping-cart',
    })
  }

  if (can('purchases.create')) {
    actions.push({
      label: 'New Purchase',
      to: '/purchases/new',
      icon: 'lucide:shopping-bag',
    })
  }

  if (can('reports.view')) {
    actions.push({
      label: 'View Reports',
      to: '/reports',
      icon: 'lucide:chart-no-axes-combined',
    })
  }

  if (isOwner.value) {
    actions.push({
      label: 'Subscription',
      to: '/subscription',
      icon: 'lucide:badge-dollar-sign',
    })
  }

  if (isOwner.value) {
    actions.push({
      label: 'Manage Staff',
      to: '/settings/staff',
      icon: 'lucide:user-round-cog',
    })
  }

  return actions
})

const primaryMetrics = computed<PrimaryMetric[]>(() => {
  const current = report.value
  if (!current) return []

  const summary = current.summary
  const comparison = current.comparison
  const marginDelta = comparison.marginPoints
  const hasPreviousSales = comparison.netSales.previous > 0
  const marginText = !hasPreviousSales
    ? ''
    : marginDelta === 0
      ? 'Margin stable'
      : `${marginDelta > 0 ? '+' : ''}${formatDecimal(marginDelta)} pts margin`
  const marginMeta = marginText
    ? `${formatPercentValue(summary.marginPercent)} margin · ${marginText}`
    : `${formatPercentValue(summary.marginPercent)} margin`

  return [
    {
      id: 'net-sales',
      label: 'Net sales',
      value: formatMoney(summary.netSales),
      icon: 'lucide:circle-dollar-sign',
      tone: 'blue',
      comparison: getComparisonView(comparison.netSales),
      meta: `Collected ${formatMoney(summary.collected)}${
        summary.salesOutstanding > 0
          ? ` · ${formatMoney(summary.salesOutstanding)} outstanding`
          : ''
      }`,
    },
    {
      id: 'gross-profit',
      label: 'Estimated gross profit',
      value: formatMoney(summary.grossProfit),
      icon: 'lucide:trending-up',
      tone: 'green',
      comparison: getComparisonView(comparison.grossProfit),
      meta: marginMeta,
    },
    {
      id: 'sales-orders',
      label: 'Sales orders',
      value: formatNumber(summary.salesOrders),
      icon: 'lucide:receipt-text',
      tone: 'violet',
      comparison: getComparisonView(comparison.salesOrders),
      meta: `${formatNumber(summary.itemsSold)} ${
        summary.itemsSold === 1 ? 'item' : 'items'
      } sold`,
    },
    {
      id: 'average-sale',
      label: 'Average sale',
      value: formatMoney(summary.averageOrderValue),
      icon: 'lucide:wallet',
      tone: 'amber',
      comparison: getComparisonView(comparison.averageOrderValue),
      meta: `${formatNumber(summary.salesOrders)} ${
        summary.salesOrders === 1 ? 'order' : 'orders'
      } this period`,
    },
  ]
})

const operations = computed<OperationMetric[]>(() => {
  const current = report.value
  if (!current) return []

  const summary = current.summary
  const paidPercent =
    summary.purchasesTotal > 0
      ? Math.round((summary.purchasesPaid / summary.purchasesTotal) * 100)
      : 0

  return [
    {
      id: 'purchases',
      label: 'Purchases',
      value: formatMoney(summary.purchasesTotal),
      icon: 'lucide:shopping-bag',
      tone: 'orange',
      meta: `${formatNumber(summary.purchasesOrders)} received ${
        summary.purchasesOrders === 1 ? 'order' : 'orders'
      } · ${paidPercent}% paid`,
    },
    {
      id: 'supplier-balance',
      label: 'Supplier balance',
      value: formatMoney(summary.purchasesOutstanding),
      icon: 'lucide:landmark',
      tone: 'rose',
      meta:
        summary.purchasesOutstanding > 0
          ? `${formatMoney(summary.purchasesPaid)} paid to suppliers`
          : 'All supplier balances settled',
    },
    {
      id: 'inventory-value',
      label: 'Inventory value',
      value: formatMoney(summary.inventoryCostValue),
      icon: 'lucide:warehouse',
      tone: 'teal',
      meta: `${formatMoney(summary.inventoryRetailValue)} retail · ${formatNumber(
        summary.inventoryUnits,
      )} units`,
    },
    {
      id: 'stock-alerts',
      label: 'Low stock alerts',
      value: formatNumber(summary.lowStockCount),
      icon: 'lucide:triangle-exclamation-point',
      tone: summary.lowStockCount > 0 ? 'red' : 'green',
      meta:
        summary.lowStockCount > 0
          ? `${formatNumber(summary.outOfStockCount)} out of stock · at or below minimum`
          : 'Stock levels look healthy',
    },
  ]
})

const peakSalesDay = computed(() => {
  const days = (report.value?.trend ?? []).filter(day => day.sales > 0)
  if (!days.length) return null

  return days.reduce((best, day) => (day.sales > best.sales ? day : best))
})

const paymentPalette = [
  '#3156a3',
  '#0f9f6e',
  '#e39a17',
  '#7c5cdb',
  '#d97706',
  '#0e8a8a',
]

const paymentSegments = computed(() => {
  const methods = (report.value?.paymentMethods ?? []).filter(
    method => method.amount > 0,
  )
  const total = methods.reduce((sum, method) => sum + method.amount, 0)

  let cursor = 0

  return methods.map((method, index) => {
    const share = total > 0 ? (method.amount / total) * 100 : 0
    const start = cursor
    cursor += share

    return {
      ...method,
      label: paymentMethodLabel(method.method),
      color: paymentPalette[index % paymentPalette.length]!,
      share,
      start,
      end: cursor,
    }
  })
})

const paymentTotal = computed(() =>
  paymentSegments.value.reduce((sum, segment) => sum + segment.amount, 0),
)

const paymentCount = computed(() =>
  paymentSegments.value.reduce((sum, segment) => sum + segment.count, 0),
)

const paymentGradient = computed(() => {
  const segments = paymentSegments.value
  if (!segments.length) return 'conic-gradient(#e9eef5 0% 100%)'

  const stops = segments
    .map(
      segment =>
        `${segment.color} ${segment.start.toFixed(3)}% ${segment.end.toFixed(3)}%`,
    )
    .join(', ')

  return `conic-gradient(${stops})`
})

const topProductMaxRevenue = computed(() =>
  Math.max(...(report.value?.topProducts ?? []).map(product => product.revenue), 0),
)

const remainingLowStock = computed(() => {
  if (!report.value) return 0
  return Math.max(
    report.value.summary.lowStockCount - report.value.lowStock.length,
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

function getPresetRange(preset: RangePreset) {
  const end = toDateKey(new Date())
  let start = end

  if (preset === '7d') start = addDays(end, -6)
  else if (preset === '30d') start = addDays(end, -29)
  else if (preset === '90d') start = addDays(end, -89)
  else if (preset === 'month') start = `${end.slice(0, 7)}-01`
  else if (preset === 'year') start = `${end.slice(0, 4)}-01-01`

  return { from: start, to: end }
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

function formatShortDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function formatRangeLabel(from: string, to: string) {
  if (from === to) return formatLongDate(from)
  return `${formatLongDate(from)} – ${formatLongDate(to)}`
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value)
}

function formatDecimal(value: number) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(value)
}

function formatMoney(value: number) {
  const code = reportCurrency.value
  const digits = code === 'USD' ? 2 : 0

  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)} ${code}`
}

function formatCompactMoney(value: number) {
  const formatted = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)

  return `${formatted} ${reportCurrency.value}`
}

function formatPercentValue(value: number) {
  return `${new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(value)}%`
}

function formatShare(value: number) {
  if (value > 0 && value < 1) return '<1%'
  return formatPercentValue(value)
}

function getComparisonView(
  metric: DashboardComparisonMetric,
): ComparisonView {
  const title = `Previous period: ${formatMoney(metric.previous)}`

  if (metric.changePercent === null) {
    return {
      label: 'No prior data',
      tone: 'flat',
      icon: null,
      title,
    }
  }

  const value = metric.changePercent
  const tone =
    value > 0 ? 'positive' : value < 0 ? 'negative' : 'flat'
  const icon =
    value > 0
      ? 'lucide:arrow-up-right'
      : value < 0
        ? 'lucide:arrow-down-right'
        : null

  return {
    label: `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatPercentValue(
      Math.abs(value),
    )}`,
    tone,
    icon,
    title,
  }
}

function paymentMethodLabel(method: string) {
  const labels: Record<string, string> = {
    cash: 'Cash',
    bank_transfer: 'Bank Transfer',
    other: 'Other',
    payway: 'ABA PayWay / KHQR',
  }

  return labels[method] || method
}

function topProductMeta(product: ReportTopProduct) {
  return (
    [product.variantName, product.sku].filter(Boolean).join(' · ') ||
    'Standard product'
  )
}

function lowStockMeta(item: ReportLowStockItem) {
  return (
    [item.variantName, item.sku].filter(Boolean).join(' · ') ||
    'Standard product'
  )
}

function productBarWidth(revenue: number) {
  if (topProductMaxRevenue.value <= 0) return 0
  return Math.max(4, Math.round((revenue / topProductMaxRevenue.value) * 100))
}

function stockBarWidth(item: ReportLowStockItem) {
  if (item.minimumStock <= 0) return item.quantityOnHand > 0 ? 100 : 0
  if (item.quantityOnHand <= 0) return 0

  return Math.max(
    5,
    Math.min(100, Math.round((item.quantityOnHand / item.minimumStock) * 100)),
  )
}

function canOpenActivity(activity: DashboardActivity) {
  return activity.type === 'sale' ? can('sales.view') : can('purchases.view')
}

function formatActivityDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: report.value?.range.timezone,
  }).format(date)
}

function formatTime(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: report.value?.range.timezone,
  }).format(date)
}

function changePreset(preset: RangePreset) {
  const range = getPresetRange(preset)
  selectedPreset.value = preset

  if (fromDate.value === range.from && toDate.value === range.to) {
    void loadDashboard()
    return
  }

  fromDate.value = range.from
  toDate.value = range.to
}

function scheduleLoad() {
  if (loadDebounce) clearTimeout(loadDebounce)

  loadDebounce = setTimeout(() => {
    void loadDashboard()
  }, 180)
}

async function loadDashboard() {
  const currentRequestId = ++requestId
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $dashboardService.getOverview({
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
      'Unable to load the dashboard. Please try again.',
    )
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

function handleRefresh() {
  if (loading.value) return

  const range = getPresetRange(selectedPreset.value)

  if (fromDate.value !== range.from || toDate.value !== range.to) {
    fromDate.value = range.from
    toDate.value = range.to
    return
  }

  void loadDashboard()
}

watch([fromDate, toDate, currency], () => {
  scheduleLoad()
})

onMounted(() => {
  void loadDashboard()
})

onBeforeUnmount(() => {
  if (loadDebounce) clearTimeout(loadDebounce)
})
</script>

<template>
  <div
    class="dashboard-view"
    :class="{ 'is-refreshing': loading && report }"
    :aria-busy="loading"
  >
    <header class="page-heading">
      <div class="heading-copy">
        <span class="eyebrow">Business overview</span>
        <h1>{{ greeting }}, {{ firstName }}</h1>
        <p>
          A clear view of <strong>{{ businessName }}</strong> performance and
          operations.
        </p>
      </div>

      <div class="heading-actions">
        <span class="role-chip">
          <Icon name="lucide:shield-check" />
          {{ roleLabel }}
        </span>

        <span class="date-chip">
          <Icon name="lucide:calendar-days" />
          {{ currentDateLabel }}
        </span>

        <button
          type="button"
          class="refresh-button"
          :disabled="loading"
          :aria-busy="loading"
          @click="handleRefresh"
        >
          <Icon
            name="lucide:refresh-cw"
            :class="{ spinning: loading }"
          />
          {{ loading ? 'Refreshing...' : 'Refresh' }}
        </button>
      </div>
    </header>

    <section class="dashboard-controls" aria-label="Dashboard filters">
      <div class="preset-tabs" role="group" aria-label="Dashboard period">
        <button
          v-for="preset in presets"
          :key="preset.id"
          type="button"
          :aria-pressed="selectedPreset === preset.id"
          :class="{ active: selectedPreset === preset.id }"
          @click="changePreset(preset.id)"
        >
          {{ preset.label }}
        </button>
      </div>

      <div class="currency-switch" role="group" aria-label="Dashboard currency">
        <button
          type="button"
          :aria-pressed="currency === 'USD'"
          :class="{ active: currency === 'USD' }"
          @click="currency = 'USD'"
        >
          USD
        </button>
        <button
          type="button"
          :aria-pressed="currency === 'KHR'"
          :class="{ active: currency === 'KHR' }"
          @click="currency = 'KHR'"
        >
          KHR
        </button>
      </div>

      <div class="control-summary">
        <Icon name="lucide:calendar-days" />
        <span>{{ periodLabel }}</span>
        <span class="summary-separator">·</span>
        <span>{{ rangeDayCount }} days</span>
        <template v-if="report">
          <span class="summary-separator">·</span>
          <span>{{ report.range.timezone.replaceAll('_', ' ') }}</span>
        </template>
      </div>
    </section>

    <nav
      v-if="quickActions.length"
      class="quick-actions"
      aria-label="Quick actions"
    >
      <span class="quick-actions-label">
        <Icon name="lucide:sparkles" />
        Quick actions
      </span>

      <NuxtLink
        v-for="(action, index) in quickActions"
        :key="action.to"
        :to="action.to"
        class="quick-action"
        :class="{ 'quick-action-primary': index === 0 }"
      >
        <Icon :name="action.icon" />
        {{ action.label }}
        <Icon name="lucide:arrow-right" class="quick-action-arrow" />
      </NuxtLink>
    </nav>

    <div
      v-if="loading && !report"
      class="dashboard-skeleton"
      role="status"
      aria-label="Loading dashboard"
    >
      <div class="skeleton-grid">
        <div v-for="index in 4" :key="index" class="skeleton-card">
          <span class="skeleton-line skeleton-short" />
          <span class="skeleton-line skeleton-value" />
          <span class="skeleton-line skeleton-medium" />
        </div>
      </div>

      <div class="skeleton-grid skeleton-two-columns">
        <div class="skeleton-card skeleton-chart" />
        <div class="skeleton-card skeleton-chart" />
      </div>

      <p class="skeleton-caption">Preparing your dashboard...</p>
    </div>

    <section
      v-else-if="errorMessage"
      class="dashboard-state dashboard-error"
      role="alert"
    >
      <span class="state-icon">
        <Icon name="lucide:triangle-exclamation-point" />
      </span>
      <h2>Unable to load dashboard</h2>
      <p>{{ errorMessage }}</p>
      <button type="button" class="retry-button" @click="handleRefresh">
        Try Again
      </button>
    </section>

    <template v-else-if="report">
      <section class="metric-grid" aria-label="Sales performance">
        <article
          v-for="metric in primaryMetrics"
          :key="metric.id"
          class="metric-card"
        >
          <div class="metric-top">
            <span class="metric-icon" :class="`tone-${metric.tone}`">
              <Icon :name="metric.icon" />
            </span>

            <span
              class="comparison-badge"
              :class="`comparison-${metric.comparison.tone}`"
              :title="metric.comparison.title"
              :aria-label="`${metric.comparison.label} versus previous period`"
            >
              <Icon
                v-if="metric.comparison.icon"
                :name="metric.comparison.icon"
              />
              {{ metric.comparison.label }}
            </span>
          </div>

          <p class="metric-label">{{ metric.label }}</p>
          <strong class="metric-value">{{ metric.value }}</strong>
          <p class="metric-meta">{{ metric.meta }}</p>
        </article>
      </section>

      <section class="operations-grid" aria-label="Operations snapshot">
        <article
          v-for="operation in operations"
          :key="operation.id"
          class="operation-card"
        >
          <span class="operation-icon" :class="`tone-${operation.tone}`">
            <Icon :name="operation.icon" />
          </span>

          <div class="operation-copy">
            <span class="operation-label">{{ operation.label }}</span>
            <strong class="operation-value">{{ operation.value }}</strong>
            <p class="operation-meta">{{ operation.meta }}</p>
          </div>
        </article>
      </section>

      <div class="dashboard-grid main-grid">
        <section class="card chart-card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Performance</span>
              <h2>Sales &amp; purchases</h2>
              <p>Completed sales and received purchases, by day.</p>
            </div>

            <span v-if="peakSalesDay" class="peak-chip">
              <Icon name="lucide:sparkles" />
              <span>Peak</span>
              {{ formatShortDate(peakSalesDay.date) }} ·
              {{ formatMoney(peakSalesDay.sales) }}
            </span>
          </div>

          <ReportTrendChart
            :points="report.trend"
            :currency="report.range.currency"
          />
        </section>

        <section class="card payment-card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Collections</span>
              <h2>Payment mix</h2>
              <p>How customers paid this period.</p>
            </div>
          </div>

          <div v-if="!paymentSegments.length" class="empty-panel">
            <Icon name="lucide:wallet" />
            <p>No customer payments recorded in this period.</p>
          </div>

          <div v-else class="payment-content">
            <div class="donut-wrap">
              <div class="donut" :style="{ background: paymentGradient }">
                <div class="donut-center">
                  <span>Collected</span>
                  <strong>{{ formatCompactMoney(paymentTotal) }}</strong>
                  <small>
                    {{ formatNumber(paymentCount) }}
                    {{ paymentCount === 1 ? 'payment' : 'payments' }}
                  </small>
                </div>
              </div>
            </div>

            <div class="payment-legend">
              <div
                v-for="segment in paymentSegments"
                :key="segment.method"
                class="legend-row"
              >
                <span
                  class="legend-dot"
                  :style="{ background: segment.color }"
                />

                <div class="legend-copy">
                  <strong>{{ segment.label }}</strong>
                  <small>
                    {{ formatNumber(segment.count) }}
                    {{ segment.count === 1 ? 'payment' : 'payments' }}
                  </small>
                </div>

                <div class="legend-value">
                  <strong>{{ formatMoney(segment.amount) }}</strong>
                  <small>{{ formatShare(segment.share) }}</small>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div class="dashboard-grid lists-grid">
        <section class="card products-card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Best sellers</span>
              <h2>Top products</h2>
              <p>Products ranked by revenue in this period.</p>
            </div>

            <span v-if="report.topProducts.length" class="count-chip">
              Top {{ report.topProducts.length }}
            </span>
          </div>

          <div v-if="!report.topProducts.length" class="empty-panel">
            <Icon name="lucide:package" />
            <p>No product sales in this period.</p>
          </div>

          <div v-else class="top-products-list">
            <article
              v-for="(product, index) in report.topProducts"
              :key="`${product.productId}:${product.variantId || 'standard'}`"
              class="top-product-row"
            >
              <span
                class="rank-badge"
                :class="{ 'rank-badge-first': index === 0 }"
              >
                {{ index + 1 }}
              </span>

              <div class="top-product-body">
                <div class="top-product-heading">
                  <strong>{{ product.name }}</strong>
                  <span class="top-product-value">
                    {{ formatMoney(product.revenue) }}
                  </span>
                </div>

                <div class="top-product-subline">
                  <small>{{ topProductMeta(product) }}</small>
                  <small>
                    {{ formatNumber(product.quantitySold) }}
                    {{ product.quantitySold === 1 ? 'unit' : 'units' }} sold
                  </small>
                </div>

                <div class="product-progress">
                  <span
                    :style="{
                      width: `${productBarWidth(product.revenue)}%`,
                    }"
                  />
                </div>
              </div>
            </article>
          </div>
        </section>

        <section class="card stock-card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Inventory health</span>
              <h2>Low stock alerts</h2>
              <p>Items at or below their minimum stock level.</p>
            </div>

            <NuxtLink
              v-if="can('inventory.view')"
              to="/inventory"
              class="card-link"
            >
              Open inventory
              <Icon name="lucide:arrow-right" />
            </NuxtLink>
          </div>

          <div v-if="!report.lowStock.length" class="healthy-state">
            <span class="healthy-icon">
              <Icon name="lucide:circle-check" />
            </span>
            <div>
              <strong>All stock levels look healthy</strong>
              <p>No items are at or below their minimum stock level.</p>
            </div>
          </div>

          <div v-else class="stock-list">
            <article
              v-for="item in report.lowStock"
              :key="`${item.productId}:${item.variantId || 'standard'}`"
              class="stock-row"
            >
              <div class="stock-row-top">
                <div class="stock-name">
                  <strong>{{ item.name }}</strong>
                  <small>{{ lowStockMeta(item) }}</small>
                </div>

                <span
                  class="stock-status"
                  :class="{ 'stock-status-out': item.quantityOnHand === 0 }"
                >
                  {{ item.quantityOnHand === 0 ? 'Out of stock' : 'Low stock' }}
                </span>
              </div>

              <div class="stock-progress">
                <span
                  :style="{ width: `${stockBarWidth(item)}%` }"
                />
              </div>

              <div class="stock-numbers">
                <span>
                  <strong>{{ formatNumber(item.quantityOnHand) }}</strong>
                  on hand
                </span>
                <span>Minimum {{ formatNumber(item.minimumStock) }}</span>
              </div>
            </article>
          </div>

          <p v-if="remainingLowStock > 0" class="more-stock-note">
            +{{ formatNumber(remainingLowStock) }} more
            {{ remainingLowStock === 1 ? 'item' : 'items' }} need attention.
          </p>

          <p v-if="report.lowStock.length" class="snapshot-note">
            <Icon name="lucide:lightbulb" />
            Current stock snapshot — not filtered by the selected date range.
          </p>
        </section>
      </div>

      <section class="card activity-card">
        <div class="card-heading">
          <div>
            <span class="card-eyebrow">Timeline</span>
            <h2>Recent activity</h2>
            <p>Completed sales and received purchases from this period.</p>
          </div>
        </div>

        <div v-if="!report.recentActivity.length" class="empty-panel">
          <Icon name="lucide:activity" />
          <p>No completed sales or received purchases in this period.</p>
        </div>

        <div v-else class="activity-list">
          <article
            v-for="activity in report.recentActivity"
            :key="activity.id"
            class="activity-row"
          >
            <span
              class="activity-icon"
              :class="`activity-${activity.type}`"
            >
              <Icon
                :name="
                  activity.type === 'sale'
                    ? 'lucide:shopping-cart'
                    : 'lucide:shopping-bag'
                "
              />
            </span>

            <div class="activity-main">
              <div class="activity-heading">
                <strong>{{ activity.reference }}</strong>
                <span
                  class="activity-type"
                  :class="`activity-type-${activity.type}`"
                >
                  {{ activity.type === 'sale' ? 'Sale' : 'Purchase' }}
                </span>
              </div>
              <p>{{ activity.party }}</p>
            </div>

            <div class="activity-amount">
              <strong>
                {{ activity.type === 'sale' ? '+' : '−' }}
                {{ formatMoney(activity.amount) }}
              </strong>
              <small>{{ formatActivityDate(activity.occurredAt) }}</small>
            </div>

            <NuxtLink
              v-if="canOpenActivity(activity)"
              :to="activity.href"
              class="activity-open"
              :aria-label="`Open ${activity.reference}`"
            >
              <Icon name="lucide:arrow-up-right" />
            </NuxtLink>
            <span v-else class="activity-open-placeholder" />
          </article>
        </div>
      </section>

      <footer class="dashboard-footer">
        <span>
          <Icon name="lucide:lightbulb" />
          Estimated profit uses current cost prices and exchange rates.
          Comparisons are against the previous equal-length period.
        </span>

        <span class="generated-at">
          Updated {{ formatTime(report.generatedAt) }} ·
          {{ report.range.timezone }}
        </span>
      </footer>
    </template>
  </div>
</template>

<style scoped lang="scss">
.dashboard-view {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding-bottom: 28px;
  transition: opacity 0.15s ease;

  &.is-refreshing {
    opacity: 0.82;
  }
}

.page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 18px;

  h1 {
    margin: 5px 0 6px;
    color: #172033;
    font-size: clamp(25px, 2.5vw, 31px);
    font-weight: 760;
    letter-spacing: -0.8px;
    line-height: 1.22;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 13px;
    line-height: 1.6;

    strong {
      color: #344054;
      font-weight: 700;
    }
  }
}

.eyebrow {
  display: block;
  color: #3156a3;
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.heading-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-shrink: 0;
}

.role-chip,
.date-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 11px;
  border: 1px solid #e6ebf2;
  border-radius: 9px;
  background: #fff;
  color: #667085;
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;

  > .iconify {
    color: #3156a3;
    font-size: 14px;
  }
}

.role-chip {
  color: #3156a3;
  background: #f5f8ff;
  border-color: #dce6f9;
}

.refresh-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 38px;
  padding: 0 13px;
  border: 1px solid #d9dee9;
  border-radius: 9px;
  background: #fff;
  color: #475467;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: #f8fafc;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.spinning {
  animation: spin 0.8s linear infinite;
}

.dashboard-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 11px;
  padding: 12px 13px;
  margin-bottom: 13px;
  border: 1px solid #e8ecf2;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 4px 16px rgb(16 24 40 / 3%);
}

.preset-tabs,
.currency-switch {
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
      color: #3156a3;
    }

    &.active {
      background: #fff;
      color: #3156a3;
      box-shadow: 0 1px 5px rgb(16 24 40 / 10%);
    }
  }
}

.currency-switch {
  margin-left: auto;
  padding: 3px;
  border: 1px solid #e3e6ee;
  background: #f8fafc;

  button {
    min-width: 43px;
    padding: 6px 9px;

    &.active {
      background: #3156a3;
      color: #fff;
      box-shadow: none;
    }
  }
}

.control-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  width: 100%;
  padding-top: 9px;
  border-top: 1px solid #eef0f4;
  color: #667085;
  font-size: 11px;

  > .iconify {
    margin-right: 2px;
    color: #3156a3;
    font-size: 14px;
  }
}

.summary-separator {
  color: #b5bdcb;
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}

.quick-actions-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-right: 3px;
  color: #8b93a5;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;

  > .iconify {
    color: #d99a2b;
    font-size: 14px;
  }
}

.quick-action {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid #e2e7f0;
  border-radius: 8px;
  background: #fff;
  color: #475467;
  font-size: 11px;
  font-weight: 650;
  text-decoration: none;
  transition:
    border-color 0.16s ease,
    background 0.16s ease,
    color 0.16s ease;

  &:hover {
    border-color: #aebedf;
    background: #f8faff;
    color: #3156a3;
  }
}

.quick-action-primary {
  border-color: #3156a3;
  background: #3156a3;
  color: #fff;

  &:hover {
    background: #274886;
    color: #fff;
  }
}

.quick-action-arrow {
  color: #a4afc1;
  font-size: 13px;
}

.quick-action-primary .quick-action-arrow {
  color: rgb(255 255 255 / 75%);
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 13px;
  margin-bottom: 13px;
}

.metric-card {
  min-width: 0;
  padding: 16px 17px 15px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 6px 18px -14px rgb(16 24 40 / 25%);
}

.metric-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.metric-icon,
.operation-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  border-radius: 9px;
}

.metric-icon {
  width: 34px;
  height: 34px;
  font-size: 17px;
}

.metric-label,
.operation-label {
  margin: 0;
  color: #7b8499;
  font-size: 11px;
  font-weight: 650;
}

.metric-value {
  display: block;
  margin: 4px 0 6px;
  overflow: hidden;
  color: #172033;
  font-size: clamp(19px, 1.8vw, 24px);
  font-weight: 760;
  letter-spacing: -0.5px;
  line-height: 1.26;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metric-meta {
  min-height: 16px;
  margin: 0;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.55;
}

.comparison-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
  padding: 4px 7px;
  border-radius: 20px;
  font-size: 10px;
  font-weight: 750;
  line-height: 1.2;
  white-space: nowrap;

  > .iconify {
    font-size: 12px;
  }
}

.comparison-positive {
  background: #ecfdf3;
  color: #027a48;
}

.comparison-negative {
  background: #fef3f2;
  color: #b42318;
}

.comparison-flat {
  background: #f2f4f7;
  color: #667085;
}

.comparison-new {
  background: #eff4ff;
  color: #3156a3;
}

.tone-blue {
  background: #eef4ff;
  color: #3156a3;
}

.tone-green {
  background: #ecfdf3;
  color: #027a48;
}

.tone-violet {
  background: #f1edff;
  color: #6941c6;
}

.tone-amber {
  background: #fff7e6;
  color: #b26a05;
}

.tone-orange {
  background: #fff3e8;
  color: #c2410c;
}

.tone-rose {
  background: #fff1f2;
  color: #be123c;
}

.tone-teal {
  background: #e8faf6;
  color: #0f766e;
}

.tone-red {
  background: #fef3f2;
  color: #b42318;
}

.operations-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 13px;
  margin-bottom: 16px;
}

.operation-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  padding: 13px 14px;
  border: 1px solid #e8ecf2;
  border-radius: 12px;
  background: #fff;
}

.operation-icon {
  width: 32px;
  height: 32px;
  font-size: 16px;
}

.operation-copy {
  min-width: 0;
}

.operation-value {
  display: block;
  margin: 4px 0 2px;
  overflow: hidden;
  color: #172033;
  font-size: 15px;
  font-weight: 750;
  letter-spacing: -0.2px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.operation-meta {
  margin: 0;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.5;
}

.dashboard-grid {
  display: grid;
  align-items: start;
  gap: 16px;
  margin-bottom: 16px;
}

.main-grid {
  grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr);
}

.lists-grid {
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
}

.card {
  min-width: 0;
  padding: 18px 19px;
  border: 1px solid #e8ecf2;
  border-radius: 15px;
  background: #fff;
  box-shadow: 0 6px 20px -18px rgb(16 24 40 / 28%);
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
    font-weight: 720;
    letter-spacing: -0.2px;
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

.peak-chip,
.count-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 5px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
}

.peak-chip {
  background: #fff8ec;
  color: #9a6700;

  > .iconify {
    font-size: 12px;
  }

  > span {
    color: #b9892c;
    font-weight: 600;
  }
}

.count-chip {
  background: #f1f4fa;
  color: #3156a3;
}

.chart-card {
  padding-bottom: 15px;
}

.empty-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 160px;
  padding: 16px;
  color: #98a2b3;
  font-size: 11px;
  text-align: center;

  > .iconify {
    font-size: 25px;
    color: #b4bdcb;
  }

  p {
    margin: 0;
  }
}

.payment-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.donut-wrap {
  display: flex;
  justify-content: center;
  padding: 4px 0 2px;
}

.donut {
  display: grid;
  place-items: center;
  width: 142px;
  height: 142px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgb(16 24 40 / 4%);
}

.donut-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 98px;
  height: 98px;
  border-radius: 50%;
  background: #fff;
  text-align: center;

  span {
    color: #98a2b3;
    font-size: 9px;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  strong {
    margin: 3px 0 2px;
    color: #172033;
    font-size: 14px;
    font-weight: 760;
    letter-spacing: -0.3px;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
  }
}

.payment-legend {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.legend-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.legend-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;

  strong {
    overflow: hidden;
    color: #344054;
    font-size: 11px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
  }
}

.legend-value {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;

  strong {
    color: #172033;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
  }
}

.top-products-list,
.stock-list {
  display: flex;
  flex-direction: column;
}

.top-product-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 0;

  & + & {
    border-top: 1px solid #f0f2f6;
  }
}

.rank-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: #f1f4fa;
  color: #667085;
  font-size: 10px;
  font-weight: 750;
}

.rank-badge-first {
  background: #fff4d9;
  color: #9a6700;
}

.top-product-body {
  flex: 1;
  min-width: 0;
}

.top-product-heading,
.top-product-subline,
.stock-row-top,
.stock-numbers {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.top-product-heading {
  strong {
    overflow: hidden;
    color: #344054;
    font-size: 12px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.top-product-value {
  flex: none;
  color: #172033;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.top-product-subline {
  margin-top: 2px;

  small {
    overflow: hidden;
    color: #98a2b3;
    font-size: 9px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.product-progress {
  height: 4px;
  margin-top: 7px;
  overflow: hidden;
  border-radius: 20px;
  background: #eef1f6;

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: #3156a3;
  }
}

.card-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding-top: 4px;
  color: #3156a3;
  font-size: 10px;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;

  &:hover {
    text-decoration: underline;
  }

  > .iconify {
    font-size: 12px;
  }
}

.stock-row {
  padding: 10px 0;

  & + & {
    border-top: 1px solid #f0f2f6;
  }
}

.stock-name {
  display: flex;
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
    font-size: 9px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.stock-status {
  flex: none;
  padding: 4px 7px;
  border-radius: 20px;
  background: #fff7e2;
  color: #9a6700;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}

.stock-status-out {
  background: #fef2f2;
  color: #b91c1c;
}

.stock-progress {
  height: 4px;
  margin-top: 8px;
  overflow: hidden;
  border-radius: 20px;
  background: #eef1f6;

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: #d99a2b;
  }
}

.stock-numbers {
  margin-top: 5px;
  color: #98a2b3;
  font-size: 9px;

  strong {
    color: #344054;
    font-size: 10px;
    font-weight: 700;
  }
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
    line-height: 1.5;
  }
}

.healthy-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #ecfdf3;
  color: #027a48;
  font-size: 19px;
}

.more-stock-note,
.snapshot-note {
  margin: 10px 0 0;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.5;
}

.more-stock-note {
  color: #9a6700;
}

.snapshot-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;

  > .iconify {
    flex: none;
    color: #d99a2b;
    font-size: 14px;
  }
}

.activity-card {
  margin-bottom: 14px;
}

.activity-list {
  display: flex;
  flex-direction: column;
}

.activity-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  padding: 10px 0;

  & + & {
    border-top: 1px solid #f0f2f6;
  }
}

.activity-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  font-size: 15px;
}

.activity-sale {
  background: #eef4ff;
  color: #3156a3;
}

.activity-purchase {
  background: #fff3e8;
  color: #c2410c;
}

.activity-main {
  min-width: 0;

  p {
    overflow: hidden;
    margin: 3px 0 0;
    color: #98a2b3;
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.activity-heading {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;

  strong {
    overflow: hidden;
    color: #344054;
    font-size: 12px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.activity-type {
  flex: none;
  padding: 2px 6px;
  border-radius: 5px;
  font-size: 9px;
  font-weight: 700;
}

.activity-type-sale {
  background: #eef4ff;
  color: #3156a3;
}

.activity-type-purchase {
  background: #fff3e8;
  color: #c2410c;
}

.activity-amount {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;

  strong {
    color: #172033;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
    white-space: nowrap;
  }
}

.activity-open,
.activity-open-placeholder {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  font-size: 14px;
}

.activity-open {
  color: #3156a3;
  background: #f1f4fa;
  text-decoration: none;

  &:hover {
    background: #e4ecfb;
  }
}

.dashboard-footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding-top: 2px;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.55;

  > span:first-child {
    display: inline-flex;
    align-items: flex-start;
    gap: 5px;

    > .iconify {
      flex: none;
      margin-top: 1px;
      color: #d99a2b;
      font-size: 13px;
    }
  }
}

.generated-at {
  flex: none;
  white-space: nowrap;
}

.dashboard-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 320px;
  padding: 30px 16px;
  border: 1px solid #e8ecf2;
  border-radius: 15px;
  background: #fff;
  text-align: center;

  h2 {
    margin: 3px 0 0;
    color: #172033;
    font-size: 17px;
  }

  p {
    max-width: 480px;
    margin: 0;
    color: #667085;
    font-size: 12px;
    line-height: 1.6;
  }
}

.state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: #fef3f2;
  color: #b42318;
  font-size: 21px;
}

.retry-button {
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid #3156a3;
  border-radius: 8px;
  background: #3156a3;
  color: #fff;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;

  &:hover {
    background: #274886;
  }
}

.dashboard-skeleton {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.skeleton-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 13px;
}

.skeleton-two-columns {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.skeleton-card {
  min-width: 0;
  padding: 17px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
}

.skeleton-line {
  display: block;
  height: 11px;
  margin-bottom: 11px;
  border-radius: 50px;
  background: linear-gradient(
    90deg,
    #edf1f7 25%,
    #f8fafc 37%,
    #edf1f7 63%
  );
  background-size: 400% 100%;
  animation: shimmer 1.4s ease infinite;
}

.skeleton-short {
  width: 31%;
}

.skeleton-value {
  width: 65%;
  height: 23px;
}

.skeleton-medium {
  width: 48%;
}

.skeleton-chart {
  min-height: 260px;
  background:
    linear-gradient(
      90deg,
      #edf1f7 25%,
      #f8fafc 37%,
      #edf1f7 63%
    )
    0 0 / 400% 100%,
    #fff;
  background-blend-mode: normal;
  animation: shimmer 1.4s ease infinite;
}

.skeleton-caption {
  margin: 0;
  color: #98a2b3;
  font-size: 11px;
  text-align: center;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes shimmer {
  0% {
    background-position: 100% 0;
  }

  100% {
    background-position: 0 0;
  }
}

@media (max-width: 1180px) {
  .main-grid,
  .lists-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .metric-grid,
  .operations-grid,
  .skeleton-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .page-heading {
    flex-direction: column;
  }

  .heading-actions {
    justify-content: flex-start;
  }

  .currency-switch {
    margin-left: 0;
  }

  .metric-grid,
  .operations-grid,
  .skeleton-grid,
  .skeleton-two-columns {
    grid-template-columns: minmax(0, 1fr);
  }

  .dashboard-footer {
    flex-direction: column;
    gap: 6px;
  }

  .generated-at {
    white-space: normal;
  }

  .activity-row {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .activity-open,
  .activity-open-placeholder {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinning,
  .skeleton-line,
  .skeleton-chart {
    animation: none;
  }

  .dashboard-view {
    transition: none;
  }
}
</style>
