<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import useSuperAdminService from '~/services/superadmin/superadmin.service'
import type {
  SuperAdminOverview,
  SuperAdminSubscriptionStatus,
} from '~/types/superadmin'
import { getApiErrorMessage } from '@utils/api-error'

const service = useSuperAdminService()

const overview = ref<SuperAdminOverview | null>(null)
const loading = ref(true)
const errorMessage = ref('')

const statusMeta: Record<
  SuperAdminSubscriptionStatus,
  { label: string; hint: string; tone: string }
> = {
  active: { label: 'Active', hint: 'Paying or active plans', tone: 'green' },
  none: { label: 'No plan', hint: 'Legacy full access', tone: 'slate' },
  inactive: { label: 'Inactive', hint: 'Access paused', tone: 'amber' },
  expired: { label: 'Expired', hint: 'End date passed', tone: 'red' },
}

const statusCards = computed(() => {
  if (!overview.value) return []
  return (['active', 'none', 'inactive', 'expired'] as const).map((key) => ({
    key,
    ...statusMeta[key],
    count: overview.value?.subscriptionStatus[key] ?? 0,
  }))
})

const statusTotal = computed(() =>
  statusCards.value.reduce((sum, card) => sum + card.count, 0),
)

const maxPlanSubscribers = computed(() =>
  Math.max(
    ...(overview.value?.planBreakdown ?? []).map(
      plan => plan.activeSubscribers,
    ),
    0,
  ),
)

const monthlyRevenue = computed(() => {
  if (!overview.value) return ''

  const usd = formatMoney(overview.value.mrr.USD, 'USD')
  return `${usd} / mo`
})

const secondaryRevenue = computed(() => {
  if (!overview.value) return ''
  return `${formatMoney(overview.value.mrr.KHR, 'KHR')} / mo in KHR`
})

async function loadOverview() {
  loading.value = true
  errorMessage.value = ''

  try {
    overview.value = await service.getOverview()
  } catch (error) {
    overview.value = null
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load platform overview.',
    )
  } finally {
    loading.value = false
  }
}

function formatMoney(value: number, currency: 'USD' | 'KHR') {
  const digits = currency === 'USD' ? 2 : 0
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)} ${currency}`
}

function cycleLabel(cycle: string) {
  return cycle === 'yearly' ? 'year' : 'month'
}

function formatDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function statusPercent(count: number) {
  if (statusTotal.value <= 0) return 0
  return Math.round((count / statusTotal.value) * 100)
}

function planBarWidth(count: number) {
  if (maxPlanSubscribers.value <= 0) return 0
  return Math.max(5, Math.round((count / maxPlanSubscribers.value) * 100))
}

function renewalLabel(daysLeft: number) {
  if (daysLeft === 0) return 'Today'
  if (daysLeft === 1) return 'Tomorrow'
  return `in ${daysLeft} days`
}

function safeDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : formatDate(value)
}

onMounted(loadOverview)
</script>

<template>
  <div class="superadmin-view">
    <header class="admin-page-heading">
      <div>
        <span class="eyebrow">Platform administration</span>
        <h1>Platform overview</h1>
        <p>Monitor businesses, plans and subscription access across BizzFlow.</p>
      </div>

      <button
        type="button"
        class="admin-refresh-button"
        :disabled="loading"
        @click="loadOverview"
      >
        <Icon name="lucide:refresh-cw" :class="{ spinning: loading }" />
        {{ loading ? 'Refreshing...' : 'Refresh' }}
      </button>
    </header>

    <div v-if="loading && !overview" class="admin-state" role="status">
      <span class="admin-spinner" />
      <p>Loading platform overview...</p>
    </div>

    <section
      v-else-if="errorMessage && !overview"
      class="admin-state admin-error"
      role="alert"
    >
      <span class="state-icon">
        <Icon name="lucide:triangle-exclamation-point" />
      </span>
      <h2>Unable to load overview</h2>
      <p>{{ errorMessage }}</p>
      <button type="button" class="admin-refresh-button" @click="loadOverview">
        Try again
      </button>
    </section>

    <template v-else-if="overview">
      <section class="stat-grid" aria-label="Platform totals">
        <article class="stat-card">
          <span class="stat-icon tone-blue">
            <Icon name="lucide:building-complex" />
          </span>
          <div class="stat-copy">
            <span class="stat-label">Businesses</span>
            <strong class="stat-value">{{ overview.totals.businesses }}</strong>
            <p>{{ overview.totals.activeBusinesses }} active business accounts</p>
          </div>
        </article>

        <article class="stat-card">
          <span class="stat-icon tone-green">
            <Icon name="lucide:credit-card" />
          </span>
          <div class="stat-copy">
            <span class="stat-label">Active subscriptions</span>
            <strong class="stat-value">{{ overview.totals.activeSubscriptions }}</strong>
            <p>{{ overview.totals.unassignedBusinesses }} businesses without a plan</p>
          </div>
        </article>

        <article class="stat-card">
          <span class="stat-icon tone-violet">
            <Icon name="lucide:layers" />
          </span>
          <div class="stat-copy">
            <span class="stat-label">Subscription plans</span>
            <strong class="stat-value">{{ overview.totals.plans }}</strong>
            <p>{{ overview.totals.activePlans }} active plans available</p>
          </div>
        </article>

        <article class="stat-card">
          <span class="stat-icon tone-amber">
            <Icon name="lucide:circle-dollar-sign" />
          </span>
          <div class="stat-copy">
            <span class="stat-label">Monthly recurring revenue</span>
            <strong class="stat-value stat-value-money">{{ monthlyRevenue }}</strong>
            <p>{{ secondaryRevenue }}</p>
          </div>
        </article>
      </section>

      <div class="overview-grid">
        <section class="admin-card subscription-health">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Subscription health</span>
              <h2>Businesses by access state</h2>
              <p>How subscription access is distributed across all businesses.</p>
            </div>
            <span class="card-count">{{ overview.totals.businesses }} businesses</span>
          </div>

          <div class="status-list">
            <div
              v-for="card in statusCards"
              :key="card.key"
              class="status-row"
            >
              <div class="status-row-head">
                <span class="status-name">
                  <span class="status-dot" :class="`dot-${card.tone}`" />
                  <strong>{{ card.label }}</strong>
                  <small>{{ card.hint }}</small>
                </span>

                <span class="status-count">
                  <strong>{{ card.count }}</strong>
                  <small>{{ statusPercent(card.count) }}%</small>
                </span>
              </div>

              <div class="status-track">
                <span
                  :class="`fill-${card.tone}`"
                  :style="{ width: `${statusPercent(card.count)}%` }"
                />
              </div>
            </div>
          </div>
        </section>

        <section class="admin-card plan-snapshot">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Plan performance</span>
              <h2>Plans at a glance</h2>
              <p>Active subscriber count for each plan.</p>
            </div>

            <NuxtLink to="/superadmin/plans" class="card-link">
              Manage plans
              <Icon name="lucide:arrow-right" />
            </NuxtLink>
          </div>

          <div v-if="!overview.planBreakdown.length" class="empty-block">
            <Icon name="lucide:credit-card" />
            <p>No subscription plans have been created yet.</p>
            <NuxtLink to="/superadmin/plans" class="card-link">
              Create your first plan
              <Icon name="lucide:arrow-right" />
            </NuxtLink>
          </div>

          <div v-else class="plan-snapshot-list">
            <article
              v-for="plan in overview.planBreakdown"
              :key="plan.planId"
              class="plan-snapshot-row"
            >
              <div class="plan-snapshot-top">
                <div class="plan-name-block">
                  <strong>{{ plan.planName }}</strong>
                  <small>
                    {{ formatMoney(plan.price, plan.currency) }} /
                    {{ cycleLabel(plan.billingCycle) }}
                    · {{ plan.isActive ? 'Active plan' : 'Inactive plan' }}
                  </small>
                </div>

                <span class="plan-subscribers">
                  {{ plan.activeSubscribers }}
                  {{ plan.activeSubscribers === 1 ? 'subscriber' : 'subscribers' }}
                </span>
              </div>

              <div class="plan-track">
                <span :style="{ width: `${planBarWidth(plan.activeSubscribers)}%` }" />
              </div>
            </article>
          </div>
        </section>
      </div>

      <div class="overview-grid overview-grid-bottom">
        <section class="admin-card recent-businesses">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Directory</span>
              <h2>Recently added businesses</h2>
              <p>Newest business accounts on the platform.</p>
            </div>

            <NuxtLink to="/superadmin/businesses" class="card-link">
              All businesses
              <Icon name="lucide:arrow-right" />
            </NuxtLink>
          </div>

          <div v-if="!overview.recentBusinesses.length" class="empty-block">
            <Icon name="lucide:building-complex" />
            <p>No businesses registered yet.</p>
          </div>

          <div v-else class="recent-business-list">
            <NuxtLink
              v-for="business in overview.recentBusinesses"
              :key="business.id"
              :to="`/superadmin/businesses?business=${business.id}`"
              class="recent-business-row"
            >
              <span class="business-avatar">
                {{ business.name.charAt(0).toUpperCase() }}
              </span>

              <span class="business-copy">
                <strong>{{ business.name }}</strong>
                <small>
                  {{ business.owner?.firstName }} {{ business.owner?.lastName }}
                  <template v-if="business.owner?.email">
                    · {{ business.owner.email }}
                  </template>
                </small>
              </span>

              <span class="business-plan">
                {{ business.subscription.planName || 'No plan' }}
              </span>

              <span
                class="subscription-badge"
                :class="`sub-${business.subscription.status}`"
              >
                {{ statusMeta[business.subscription.status].label }}
              </span>

              <Icon name="lucide:chevron-right" class="row-chevron" />
            </NuxtLink>
          </div>
        </section>

        <section class="admin-card expiring-card">
          <div class="card-heading">
            <div>
              <span class="card-eyebrow">Upcoming renewals</span>
              <h2>Expiring soon</h2>
              <p>Subscriptions ending within the next 14 days.</p>
            </div>
          </div>

          <div v-if="!overview.expiringSoon.length" class="empty-block">
            <Icon name="lucide:circle-check" />
            <p>No subscriptions are due to expire in the next 14 days.</p>
          </div>

          <div v-else class="expiring-list">
            <NuxtLink
              v-for="item in overview.expiringSoon"
              :key="item.businessId"
              :to="`/superadmin/businesses?business=${item.businessId}`"
              class="expiring-row"
            >
              <span class="expiring-days">{{ item.daysLeft }}d</span>
              <span class="expiring-copy">
                <strong>{{ item.businessName }}</strong>
                <small>
                  {{ item.planName }} · ends {{ safeDate(item.endsAt) }}
                </small>
              </span>
              <span class="expiring-label">{{ renewalLabel(item.daysLeft) }}</span>
            </NuxtLink>
          </div>
        </section>
      </div>

      <footer class="admin-view-footer">
        <span>
          <Icon name="lucide:shield-check" />
          This console manages subscriptions and access only. Business POS data
          is never exposed here.
        </span>
        <span>Updated {{ formatDate(overview.generatedAt) }}</span>
      </footer>
    </template>
  </div>
</template>

<style scoped lang="scss">
.superadmin-view {
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
}

.admin-page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 22px;

  h1 {
    margin: 5px 0 6px;
    color: #172033;
    font-size: clamp(25px, 2.7vw, 31px);
    font-weight: 760;
    letter-spacing: -0.8px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 13px;
    line-height: 1.6;
  }
}

.eyebrow {
  display: block;
  color: #3156a3;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.admin-refresh-button {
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
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;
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

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 13px;
  margin-bottom: 16px;
}

.stat-card {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  min-width: 0;
  padding: 16px;
  border: 1px solid #e8ecf2;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 6px 20px -18px rgb(16 24 40 / 30%);
}

.stat-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 35px;
  height: 35px;
  border-radius: 9px;
  font-size: 17px;
}

.stat-copy {
  min-width: 0;
}

.stat-label {
  display: block;
  color: #7b8499;
  font-size: 10px;
  font-weight: 650;
}

.stat-value {
  display: block;
  margin: 4px 0 3px;
  color: #172033;
  font-size: 25px;
  font-weight: 760;
  letter-spacing: -0.5px;
  line-height: 1.15;
}

.stat-value-money {
  font-size: 20px;
}

.stat-copy p {
  margin: 0;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.45;
}

.tone-blue { background: #eef4ff; color: #3156a3; }
.tone-green { background: #ecfdf3; color: #027a48; }
.tone-violet { background: #f1edff; color: #6941c6; }
.tone-amber { background: #fff7e6; color: #b26a05; }

.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: 16px;
  margin-bottom: 16px;
}

.admin-card {
  min-width: 0;
  padding: 18px 19px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 6px 20px -18px rgb(16 24 40 / 28%);
}

.card-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;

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
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.card-count {
  flex: none;
  padding: 5px 8px;
  border-radius: 6px;
  background: #f1f4fa;
  color: #3156a3;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
}

.card-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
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

.status-list {
  display: flex;
  flex-direction: column;
  gap: 13px;
}

.status-row-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 5px;
}

.status-name {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;

  strong {
    color: #344054;
    font-size: 12px;
    font-weight: 650;
  }

  small {
    color: #98a2b3;
    font-size: 10px;
  }
}

.status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
}

.dot-green { background: #12a150; }
.dot-slate { background: #98a2b3; }
.dot-amber { background: #d99a2b; }
.dot-red { background: #d04444; }

.status-count {
  display: flex;
  align-items: baseline;
  gap: 5px;
  flex: none;

  strong {
    color: #172033;
    font-size: 13px;
    font-weight: 750;
  }

  small {
    color: #98a2b3;
    font-size: 10px;
  }
}

.status-track,
.plan-track {
  height: 6px;
  overflow: hidden;
  border-radius: 20px;
  background: #eef1f6;

  span {
    display: block;
    height: 100%;
    border-radius: inherit;
  }
}

.fill-green { background: #12a150; }
.fill-slate { background: #98a2b3; }
.fill-amber { background: #d99a2b; }
.fill-red { background: #d04444; }

.plan-snapshot-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.plan-snapshot-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
}

.plan-name-block {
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
    color: #98a2b3;
    font-size: 10px;
  }
}

.plan-subscribers {
  flex: none;
  color: #667085;
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.plan-track span {
  background: #5c7fd0;
}

.empty-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 150px;
  padding: 14px;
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

.recent-business-list,
.expiring-list {
  display: flex;
  flex-direction: column;
}

.recent-business-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 0;
  border-top: 1px solid #f0f2f6;
  color: inherit;
  text-decoration: none;

  &:hover .business-copy strong {
    color: #3156a3;
  }
}

.recent-business-row:first-child {
  border-top: 0;
}

.business-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 11px;
  font-weight: 750;
}

.business-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;

  strong {
    overflow: hidden;
    color: #344054;
    font-size: 12px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 0.15s ease;
  }

  small {
    overflow: hidden;
    color: #98a2b3;
    font-size: 9px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.business-plan {
  flex: none;
  max-width: 140px;
  overflow: hidden;
  color: #667085;
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subscription-badge {
  flex: none;
  padding: 4px 7px;
  border-radius: 20px;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}

.sub-active { background: #ecfdf3; color: #027a48; }
.sub-none { background: #f2f4f7; color: #667085; }
.sub-inactive { background: #fff7e6; color: #9a6700; }
.sub-expired { background: #fef2f2; color: #b91c1c; }

.row-chevron {
  flex: none;
  color: #b0bac9;
  font-size: 14px;
}

.expiring-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid #f0f2f6;
  color: inherit;
  text-decoration: none;

  &:first-child {
    border-top: 0;
  }

  &:hover .expiring-copy strong {
    color: #3156a3;
  }
}

.expiring-days {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: #fff7e6;
  color: #9a6700;
  font-size: 11px;
  font-weight: 750;
}

.expiring-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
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

.expiring-label {
  flex: none;
  color: #9a6700;
  font-size: 10px;
  font-weight: 650;
  white-space: nowrap;
}

.admin-view-footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 2px 0 0;
  color: #98a2b3;
  font-size: 10px;
  line-height: 1.5;

  > span:first-child {
    display: inline-flex;
    align-items: flex-start;
    gap: 5px;

    > .iconify {
      flex: none;
      margin-top: 1px;
      color: #3156a3;
      font-size: 13px;
    }
  }
}

.admin-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 300px;
  padding: 30px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  color: #667085;
  text-align: center;

  p {
    margin: 0;
    font-size: 12px;
  }

  h2 {
    margin: 0;
    color: #172033;
    font-size: 17px;
  }
}

.admin-spinner {
  width: 27px;
  height: 27px;
  border: 3px solid #e5eaf1;
  border-top-color: #3156a3;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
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

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 1250px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 980px) {
  .overview-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .admin-page-heading {
    flex-direction: column;
  }

  .stat-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .business-plan {
    display: none;
  }

  .admin-view-footer {
    flex-direction: column;
    gap: 5px;
  }
}
</style>
