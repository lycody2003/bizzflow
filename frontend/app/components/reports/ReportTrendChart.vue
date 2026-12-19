<script setup lang="ts">
import { computed } from 'vue'
import type { ReportCurrency, ReportTrendPoint } from '~/types/reports'

const props = defineProps<{
  points: ReportTrendPoint[]
  currency: ReportCurrency
}>()

const WIDTH = 900
const HEIGHT = 260
const PADDING = { top: 18, right: 18, bottom: 30, left: 64 }
const PLOT_WIDTH = WIDTH - PADDING.left - PADDING.right
const PLOT_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom
const BASE_Y = PADDING.top + PLOT_HEIGHT

const hasData = computed(() =>
  props.points.some((point) => point.sales > 0 || point.purchases > 0),
)

const niceMax = computed(() => {
  const max = Math.max(
    ...props.points.map((point) => Math.max(point.sales, point.purchases)),
    1,
  )

  const magnitude = 10 ** Math.floor(Math.log10(max))
  const normalised = max / magnitude

  if (normalised <= 1) return magnitude
  if (normalised <= 2) return 2 * magnitude
  if (normalised <= 5) return 5 * magnitude
  return 10 * magnitude
})

const xAt = (index: number) => {
  if (props.points.length <= 1) return PADDING.left + PLOT_WIDTH / 2
  return PADDING.left + (index / (props.points.length - 1)) * PLOT_WIDTH
}

const yAt = (value: number) =>
  PADDING.top + PLOT_HEIGHT - (value / niceMax.value) * PLOT_HEIGHT

const salesPoints = computed(() =>
  props.points.map((point, index) => ({
    x: xAt(index),
    y: yAt(point.sales),
  })),
)

const purchasePoints = computed(() =>
  props.points.map((point, index) => ({
    x: xAt(index),
    y: yAt(point.purchases),
  })),
)

function linePath(points: { x: number; y: number }[]) {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ')
}

const salesPath = computed(() => linePath(salesPoints.value))
const purchasesPath = computed(() => linePath(purchasePoints.value))

const salesAreaPath = computed(() => {
  const points = salesPoints.value
  if (!points.length) return ''

  return [
    `M ${points[0]!.x.toFixed(2)} ${BASE_Y.toFixed(2)}`,
    ...points.map((point) => `L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`),
    `L ${points[points.length - 1]!.x.toFixed(2)} ${BASE_Y.toFixed(2)}`,
    'Z',
  ].join(' ')
})

const gridLines = computed(() =>
  [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    y: PADDING.top + PLOT_HEIGHT * (1 - ratio),
    value: niceMax.value * ratio,
  })),
)

function formatShortDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

const xLabels = computed(() => {
  const points = props.points
  if (!points.length) return []

  const indexes = new Set<number>([0, points.length - 1])
  if (points.length > 2) indexes.add(Math.floor((points.length - 1) / 2))

  return Array.from(indexes)
    .sort((a, b) => a - b)
    .map((index) => ({
      x: xAt(index),
      label: formatShortDate(points[index]!.date),
      anchor: index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle',
    }))
})

function compact(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`
  return value.toFixed(0)
}
</script>

<template>
  <div class="trend-chart">
    <div class="trend-legend">
      <span><i class="legend-dot legend-sales" /> Sales</span>
      <span><i class="legend-dot legend-purchases" /> Purchases</span>
    </div>

    <div v-if="!hasData" class="trend-empty">
      <Icon name="lucide:chart-no-axes-combined" />
      <p>No sales or purchases in this date range.</p>
    </div>

    <div v-else class="trend-scroll">
      <svg
        :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
        role="img"
        :aria-label="`Sales and purchases trend in ${currency}`"
      >
        <defs>
          <linearGradient id="report-sales-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2f5bff" stop-opacity="0.2" />
            <stop offset="100%" stop-color="#2f5bff" stop-opacity="0" />
          </linearGradient>
        </defs>

        <g class="grid-lines">
          <line
            v-for="line in gridLines"
            :key="line.y"
            :x1="PADDING.left"
            :x2="WIDTH - PADDING.right"
            :y1="line.y"
            :y2="line.y"
          />
          <text
            v-for="line in gridLines"
            :key="`label-${line.y}`"
            :x="PADDING.left - 10"
            :y="line.y + 4"
            text-anchor="end"
          >
            {{ compact(line.value) }}
          </text>
        </g>

        <path :d="salesAreaPath" fill="url(#report-sales-area)" />
        <path :d="salesPath" class="trend-line trend-sales" />
        <path :d="purchasesPath" class="trend-line trend-purchases" />

        <g class="trend-axis-labels">
          <text
            v-for="label in xLabels"
            :key="`${label.x}-${label.label}`"
            :x="label.x"
            :y="HEIGHT - 7"
            :text-anchor="label.anchor"
          >
            {{ label.label }}
          </text>
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped lang="scss">
.trend-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 8px;
  color: #667085;
  font-size: 11px;
  font-weight: 600;

  span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
}

.legend-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 3px;
}

.legend-sales {
  background: #2f5bff;
}

.legend-purchases {
  background: #d98b0b;
}

.trend-scroll {
  overflow-x: auto;

  svg {
    display: block;
    width: 100%;
    min-width: 620px;
    height: auto;
  }
}

.grid-lines {
  line {
    stroke: #edf1f6;
    stroke-width: 1;
  }

  text {
    fill: #98a2b3;
    font-size: 10px;
  }
}

.trend-line {
  fill: none;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.trend-sales {
  stroke: #2f5bff;
}

.trend-purchases {
  stroke: #d98b0b;
}

.trend-axis-labels {
  text {
    fill: #8b93a5;
    font-size: 10px;
  }
}

.trend-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 220px;
  color: #98a2b3;
  font-size: 12px;
  text-align: center;

  > :first-child {
    font-size: 26px;
  }

  p {
    margin: 0;
  }
}
</style>
