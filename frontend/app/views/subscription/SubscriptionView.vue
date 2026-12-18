<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import useAuthStore from '@stores/auth.store'
import useSubscriptionBillingService from '~/services/subscription/subscription-billing.service'
import SubscriptionPaymentModal from '@components/subscription/SubscriptionPaymentModal.vue'
import type {
  BillingModule,
  BillingPayment,
  BillingPlan,
  SubscriptionBillingOverview,
} from '~/types/billing'
import { getApiErrorMessage } from '@utils/api-error'

const authStore = useAuthStore()
const billingService = useSubscriptionBillingService()

const overview = ref<SubscriptionBillingOverview | null>(null)
const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
const checkoutError = ref('')
const payingPlanId = ref<string | null>(null)

const activePayment = ref<BillingPayment | null>(null)
const paymentModalOpen = ref(false)
const autoOpenPending = ref(true)

const current = computed(() => overview.value?.current ?? null)
const pendingPayment = computed(() => overview.value?.pendingPayment ?? null)

const moduleByKey = computed(
  () =>
    new Map(
      (overview.value?.moduleCatalog ?? []).map(
        module => [module.key, module] as const,
      ),
    ),
)

const statusLabels: Record<string, string> = {
  none: 'No plan',
  active: 'Active',
  inactive: 'Inactive',
  expired: 'Expired',
}

const paymentStatusLabels: Record<string, string> = {
  pending: 'Pending',
  succeeded: 'Paid',
  failed: 'Failed',
  expired: 'Expired',
  cancelled: 'Cancelled',
  requires_review: 'In review',
}

const paymentAvailabilityMessage = computed(() => {
  const payment = overview.value?.payment
  if (!payment || payment.available) return ''

  if (payment.status === 'not_configured') {
    return 'KHQR subscription payments are not set up yet. Please contact the BizzFlow platform administrator.'
  }

  return 'KHQR subscription payments are temporarily unavailable. Please contact the BizzFlow platform administrator.'
})

const currentPlanSummary = computed(() => {
  const subscription = current.value
  if (!subscription) return ''

  if (!subscription.hasSubscription) {
    return 'This workspace does not have a plan assigned yet. Choose a plan below to activate a subscription.'
  }

  if (subscription.status === 'expired') {
    return 'Your subscription has expired. Renew a plan below to restore module access.'
  }

  if (subscription.status === 'inactive') {
    return 'Your subscription is inactive. Choose a plan below to restore access.'
  }

  return 'Your subscription is active. Renew it to extend your current end date.'
})

const currentPlanModules = computed(() => {
  if (!current.value?.hasSubscription) return []
  return current.value.modules
})

async function loadOverview() {
  loading.value = true
  errorMessage.value = ''

  try {
    overview.value = await billingService.getOverview()

    if (overview.value.pendingPayment && autoOpenPending.value) {
      activePayment.value = overview.value.pendingPayment
      paymentModalOpen.value = true
    }
  } catch (error) {
    overview.value = null
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load subscription details.',
    )
  } finally {
    loading.value = false
  }
}

function moduleLabel(key: string) {
  return moduleByKey.value.get(key)?.label || key
}

function moduleIcon(module: BillingModule | undefined) {
  return `lucide:${module?.icon || 'box'}`
}

function formatMoney(value: number, currency: 'USD' | 'KHR') {
  const digits = currency === 'USD' ? 2 : 0
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)} ${currency}`
}

function formatDate(value: string | null) {
  if (!value) return 'No expiry date'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'No expiry date'

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function formatDateTime(value: string | null) {
  if (!value) return '—'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function billingCycleLabel(cycle: string) {
  return cycle === 'yearly' ? 'year' : 'month'
}

function staffLimitText(limit: number | null) {
  if (limit === null) return 'Unlimited staff'
  if (limit === 0) return 'No staff accounts'
  return `${limit} ${limit === 1 ? 'staff seat' : 'staff seats'}`
}

function planPrice(plan: BillingPlan) {
  return `${formatMoney(plan.price, plan.currency)} / ${billingCycleLabel(
    plan.billingCycle,
  )}`
}

function isCurrentPlan(plan: BillingPlan) {
  return current.value?.planId === plan.id
}

function planActionLabel(plan: BillingPlan) {
  if (isCurrentPlan(plan)) {
    if (current.value?.status === 'active' && !current.value.endsAt) {
      return 'Current plan'
    }
    if (current.value?.status === 'active') return 'Renew plan'
    return 'Reactivate plan'
  }

  if (current.value?.status === 'active') return 'Switch to this plan'
  return 'Choose plan'
}

function planActionDisabled(plan: BillingPlan) {
  return (
    !overview.value?.payment.available ||
    !!pendingPayment.value ||
    payingPlanId.value !== null ||
    plan.price <= 0 ||
    (isCurrentPlan(plan) &&
      current.value?.status === 'active' &&
      !current.value.endsAt)
  )
}

function createIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }

  return `subscription-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`
}

async function startCheckout(plan: BillingPlan) {
  if (planActionDisabled(plan)) return

  payingPlanId.value = plan.id
  checkoutError.value = ''
  successMessage.value = ''

  try {
    const result = await billingService.checkout(
      plan.id,
      createIdempotencyKey(),
    )

    if (result.payment.status === 'succeeded') {
      await handlePaymentVerified()
      return
    }

    activePayment.value = result.payment
    paymentModalOpen.value = true
  } catch (error) {
    checkoutError.value = getApiErrorMessage(
      error,
      'Unable to start the subscription payment. Please try again.',
    )
  } finally {
    payingPlanId.value = null
  }
}

async function refreshOwnerAccess() {
  try {
    await authStore.fetchCurrentUser()
  } catch {
    // The billing page still shows the updated subscription after reload.
  }
}

async function handlePaymentVerified() {
  autoOpenPending.value = true
  paymentModalOpen.value = false
  activePayment.value = null
  successMessage.value =
    'Payment verified. Your subscription is active and your module access is now up to date.'
  await refreshOwnerAccess()
  await loadOverview()
}

async function handlePaymentCancelled() {
  autoOpenPending.value = true
  paymentModalOpen.value = false
  activePayment.value = null
  successMessage.value = 'Subscription payment cancelled. You can choose a plan again.'
  await loadOverview()
}

async function handlePaymentExpired() {
  autoOpenPending.value = true
  paymentModalOpen.value = false
  activePayment.value = null
  checkoutError.value =
    'The KHQR payment expired before it was confirmed. Please try again.'
  await loadOverview()
}

function handlePaymentClosed() {
  paymentModalOpen.value = false
  autoOpenPending.value = false
  void loadOverview()
}

function resumePendingPayment() {
  if (!pendingPayment.value) return
  autoOpenPending.value = true
  activePayment.value = pendingPayment.value
  paymentModalOpen.value = true
}

onMounted(loadOverview)
</script>

<template>
  <div class="billing-view">
    <header class="page-heading">
      <div>
        <span class="eyebrow">Billing &amp; subscription</span>
        <h1>Subscription portal</h1>
        <p>
          Choose the plan that fits your business and pay securely with ABA
          PayWay KHQR. Your plan activates automatically after payment.
        </p>
      </div>

      <button
        type="button"
        class="refresh-button"
        :disabled="loading"
        @click="loadOverview"
      >
        <Icon name="lucide:refresh-cw" :class="{ spinning: loading }" />
        {{ loading ? 'Refreshing...' : 'Refresh' }}
      </button>
    </header>

    <div v-if="successMessage" class="billing-alert alert-success" role="status">
      <Icon name="lucide:circle-check" />
      <span class="alert-message">{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="successMessage = ''">×</button>
    </div>

    <div v-if="checkoutError" class="billing-alert alert-error" role="alert">
      <Icon name="lucide:triangle-exclamation-point" />
      <span class="alert-message">{{ checkoutError }}</span>
      <button type="button" aria-label="Dismiss" @click="checkoutError = ''">×</button>
    </div>

    <div v-if="loading && !overview" class="billing-state" role="status">
      <span class="billing-spinner" />
      <p>Loading your subscription...</p>
    </div>

    <section
      v-else-if="errorMessage && !overview"
      class="billing-state billing-error"
      role="alert"
    >
      <span class="state-icon">
        <Icon name="lucide:triangle-exclamation-point" />
      </span>
      <h2>Unable to load subscription</h2>
      <p>{{ errorMessage }}</p>
      <button type="button" class="primary-button" @click="loadOverview">
        Try again
      </button>
    </section>

    <template v-else-if="overview && current">
      <div v-if="pendingPayment" class="pending-banner">
        <span class="pending-icon"><Icon name="lucide:clock-3" /></span>
        <div>
          <strong>You have a pending KHQR payment</strong>
          <p>
            {{ pendingPayment.planName }} ·
            {{ formatMoney(pendingPayment.amount, pendingPayment.currency) }}
          </p>
        </div>
        <button type="button" class="secondary-button" @click="resumePendingPayment">
          Resume payment
        </button>
      </div>

      <div
        v-if="paymentAvailabilityMessage"
        class="payment-warning"
        role="status"
      >
        <Icon name="lucide:triangle-exclamation-point" />
        <span>{{ paymentAvailabilityMessage }}</span>
      </div>

      <section class="current-card">
        <div class="current-main">
          <div class="current-heading">
            <span class="card-eyebrow">Current access</span>
            <span
              class="subscription-status"
              :class="`status-${current.status}`"
            >
              <span />
              {{ statusLabels[current.status] || current.status }}
            </span>
          </div>

          <h2>{{ current.planName || 'No plan assigned' }}</h2>
          <p class="current-description">{{ currentPlanSummary }}</p>

          <div v-if="current.hasSubscription" class="current-facts">
            <div>
              <span>Price</span>
              <strong>
                {{
                  current.price !== null && current.currency
                    ? `${formatMoney(current.price, current.currency)} / ${billingCycleLabel(
                        current.billingCycle || 'monthly',
                      )}`
                    : '—'
                }}
              </strong>
            </div>
            <div>
              <span>Renews / ends</span>
              <strong>{{ formatDate(current.endsAt) }}</strong>
            </div>
            <div>
              <span>Staff seats</span>
              <strong>
                {{ current.staffCount }}
                <template v-if="current.staffLimit !== null">
                  / {{ current.staffLimit }}
                </template>
                <template v-else> · unlimited</template>
              </strong>
            </div>
          </div>

          <div v-if="currentPlanModules.length" class="module-chips">
            <span
              v-for="moduleKey in currentPlanModules"
              :key="moduleKey"
              class="module-chip"
            >
              <Icon
                :name="moduleIcon(moduleByKey.get(moduleKey))"
              />
              {{ moduleLabel(moduleKey) }}
            </span>
          </div>
        </div>

        <div v-if="current.hasSubscription" class="current-staff-box">
          <span class="staff-box-label">Staff usage</span>
          <strong>
            {{ current.staffCount }}
            / {{ current.staffLimit === null ? '∞' : current.staffLimit }}
          </strong>
          <small>{{ staffLimitText(current.staffLimit) }}</small>
        </div>
      </section>

      <section class="plans-section">
        <div class="section-heading">
          <div>
            <span class="card-eyebrow">Choose your plan</span>
            <h2>Available plans</h2>
            <p>Plans are set by the BizzFlow platform administrator.</p>
          </div>
        </div>

        <div v-if="!overview.plans.length" class="empty-block">
          <Icon name="lucide:credit-card" />
          <h3>No subscription plans are available yet</h3>
          <p>Please contact the BizzFlow platform administrator.</p>
        </div>

        <div v-else class="plans-grid">
          <article
            v-for="plan in overview.plans"
            :key="plan.id"
            class="plan-card"
            :class="{ 'plan-card-current': isCurrentPlan(plan) }"
          >
            <div class="plan-card-top">
              <div>
                <span v-if="isCurrentPlan(plan)" class="current-tag">
                  <Icon name="lucide:check" />
                  Current plan
                </span>
              </div>
            </div>

            <h3>{{ plan.name }}</h3>
            <p class="plan-description">
              {{ plan.description || 'A BizzFlow subscription plan.' }}
            </p>

            <div class="plan-price">
              <strong>{{ formatMoney(plan.price, plan.currency) }}</strong>
              <span>/ {{ billingCycleLabel(plan.billingCycle) }}</span>
            </div>

            <div class="plan-fact">
              <Icon name="lucide:users" />
              {{ staffLimitText(plan.staffLimit) }}
            </div>

            <div class="plan-modules">
              <div
                v-for="moduleKey in plan.modules"
                :key="moduleKey"
                class="plan-module"
              >
                <span class="plan-module-icon">
                  <Icon :name="moduleIcon(moduleByKey.get(moduleKey))" />
                </span>
                <span>{{ moduleLabel(moduleKey) }}</span>
              </div>
            </div>

            <button
              type="button"
              class="plan-button"
              :class="{ 'plan-button-primary': isCurrentPlan(plan) }"
              :disabled="planActionDisabled(plan)"
              @click="startCheckout(plan)"
            >
              {{
                payingPlanId === plan.id
                  ? 'Creating KHQR...'
                  : planActionLabel(plan)
              }}
            </button>

            <p v-if="plan.price <= 0" class="plan-help">
              This plan is free. Contact the platform administrator to activate it.
            </p>
            <p
              v-else-if="
                isCurrentPlan(plan) &&
                current.status === 'active' &&
                current.endsAt
              "
              class="plan-help"
            >
              Renewing extends your existing end date.
            </p>
          </article>
        </div>
      </section>

      <section class="billing-card">
        <div class="card-heading">
          <div>
            <span class="card-eyebrow">Billing activity</span>
            <h2>Payment history</h2>
            <p>Your latest subscription payment attempts.</p>
          </div>
        </div>

        <div v-if="!overview.payments.length" class="empty-block">
          <Icon name="lucide:receipt-text" />
          <p>No subscription payments yet.</p>
        </div>

        <div v-else class="table-scroll">
          <table class="billing-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Plan</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="payment in overview.payments" :key="payment.id">
                <td>{{ formatDateTime(payment.createdAt) }}</td>
                <td>
                  <strong>{{ payment.planName }}</strong>
                  <small>
                    {{ payment.billingCycle === 'yearly' ? 'Yearly' : 'Monthly' }}
                  </small>
                </td>
                <td class="table-money">
                  {{ formatMoney(payment.amount, payment.currency) }}
                </td>
                <td>
                  <span
                    class="history-status"
                    :class="`history-${payment.status}`"
                  >
                    {{ paymentStatusLabels[payment.status] || payment.status }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <footer class="billing-footer">
        <span>
          <Icon name="lucide:shield-check" />
          Payments are processed by ABA PayWay. Your plan activates only after
          PayWay confirms the KHQR payment.
        </span>
        <span>Updated {{ formatDateTime(overview.generatedAt) }}</span>
      </footer>

      <SubscriptionPaymentModal
        v-if="paymentModalOpen && activePayment"
        :payment="activePayment"
        @verified="handlePaymentVerified"
        @cancelled="handlePaymentCancelled"
        @expired="handlePaymentExpired"
        @closed="handlePaymentClosed"
      />
    </template>
  </div>
</template>

<style scoped lang="scss">
.billing-view {
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
  padding-bottom: 26px;
}

.page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 18px;

  h1 {
    margin: 5px 0 6px;
    color: #172033;
    font-size: clamp(25px, 2.7vw, 31px);
    font-weight: 760;
    letter-spacing: -0.8px;
  }

  p {
    max-width: 760px;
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

.refresh-button,
.primary-button,
.secondary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 14px;
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.refresh-button,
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

.spinning {
  animation: spin 0.8s linear infinite;
}

.billing-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 13px;
  padding: 11px 12px;
  border-radius: 9px;
  font-size: 11px;
  line-height: 1.5;

  > button {
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 17px;
    line-height: 1;
  }
}

.alert-message {
  flex: 1;
}

.alert-success {
  border: 1px solid #b7ebcd;
  background: #ecfdf3;
  color: #027a48;
}

.alert-error {
  border: 1px solid #fecdca;
  background: #fef3f2;
  color: #b42318;
}

.pending-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 13px;
  margin-bottom: 13px;
  border: 1px solid #f5d894;
  border-radius: 10px;
  background: #fffcf5;

  > div {
    flex: 1;
    min-width: 0;
  }

  strong {
    color: #7a4b00;
    font-size: 11px;
    font-weight: 700;
  }

  p {
    margin: 3px 0 0;
    color: #9a6700;
    font-size: 10px;
  }
}

.pending-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: #fff3d6;
  color: #9a6700;
  font-size: 15px;
}

.payment-warning {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-bottom: 13px;
  padding: 10px 12px;
  border: 1px solid #dce6f9;
  border-radius: 9px;
  background: #f7faff;
  color: #4f617c;
  font-size: 10px;
  line-height: 1.55;

  > .iconify {
    flex: none;
    margin-top: 1px;
    color: #3156a3;
    font-size: 14px;
  }
}

.current-card {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 20px;
  margin-bottom: 20px;
  border: 1px solid #e4e9f1;
  border-radius: 15px;
  background:
    radial-gradient(circle at 100% 0%, rgb(92 127 208 / 11%), transparent 34%),
    #fff;
  box-shadow: 0 6px 20px -18px rgb(16 24 40 / 30%);
}

.current-main {
  min-width: 0;
  flex: 1;
}

.current-heading {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 7px;
}

.card-eyebrow {
  color: #98a2b3;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.subscription-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px;
  border-radius: 20px;
  background: #f2f4f7;
  color: #667085;
  font-size: 9px;
  font-weight: 700;

  > span {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
  }
}

.status-active { background: #ecfdf3; color: #027a48; }
.status-inactive { background: #fff7e6; color: #9a6700; }
.status-expired { background: #fef2f2; color: #b91c1c; }
.status-none { background: #f2f4f7; color: #667085; }

.current-card h2 {
  margin: 0;
  color: #172033;
  font-size: 23px;
  font-weight: 760;
  letter-spacing: -0.4px;
}

.current-description {
  margin: 6px 0 15px;
  color: #667085;
  font-size: 11px;
  line-height: 1.55;
}

.current-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;

  > div {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  span {
    color: #98a2b3;
    font-size: 9px;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  strong {
    color: #344054;
    font-size: 12px;
    font-weight: 700;
  }
}

.current-staff-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex: none;
  gap: 3px;
  padding: 11px 13px;
  border: 1px solid #dce6f9;
  border-radius: 10px;
  background: #f7faff;

  strong {
    color: #3156a3;
    font-size: 20px;
    font-weight: 760;
    white-space: nowrap;
  }

  small {
    color: #7c8da8;
    font-size: 9px;
  }
}

.staff-box-label {
  color: #98a2b3;
  font-size: 9px;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.module-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 14px;
}

.module-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 7px;
  border-radius: 6px;
  background: #f4f7fc;
  color: #4f617c;
  font-size: 9px;
  font-weight: 650;

  > .iconify {
    color: #6685bf;
    font-size: 12px;
  }
}

.section-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;

  h2 {
    margin: 3px 0 0;
    color: #172033;
    font-size: 19px;
    font-weight: 730;
  }

  p {
    margin: 4px 0 0;
    color: #98a2b3;
    font-size: 10px;
  }
}

.plans-section {
  margin-bottom: 20px;
}

.plans-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
  gap: 13px;
}

.plan-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 17px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 6px 20px -18px rgb(16 24 40 / 26%);
}

.plan-card-current {
  border-color: #9fb4e2;
  box-shadow: 0 8px 26px -16px rgb(49 86 163 / 30%);
}

.plan-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 20px;
  margin-bottom: 6px;
}

.current-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 6px;
  border-radius: 5px;
  background: #3156a3;
  color: #fff;
  font-size: 8px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.plan-card h3 {
  margin: 0;
  color: #172033;
  font-size: 16px;
  font-weight: 730;
}

.plan-description {
  min-height: 30px;
  margin: 5px 0 12px;
  color: #667085;
  font-size: 10px;
  line-height: 1.5;
}

.plan-price {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin-bottom: 9px;

  strong {
    color: #172033;
    font-size: 22px;
    font-weight: 760;
    letter-spacing: -0.4px;
  }

  span {
    color: #98a2b3;
    font-size: 10px;
  }
}

.plan-fact {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 0;
  color: #667085;
  font-size: 10px;
  font-weight: 600;

  > .iconify {
    color: #7f96c2;
    font-size: 13px;
  }
}

.plan-modules {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 9px 0 14px;
  padding-top: 10px;
  border-top: 1px solid #eef0f4;
}

.plan-module {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #475467;
  font-size: 10px;
  font-weight: 600;
}

.plan-module-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 12px;
}

.plan-button {
  min-height: 35px;
  margin-top: auto;
  padding: 0 12px;
  border: 1px solid #cfdaed;
  border-radius: 8px;
  background: #fff;
  color: #3156a3;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 700;

  &:hover:not(:disabled) {
    border-color: #3156a3;
    background: #f7faff;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.plan-button-primary {
  border-color: #3156a3;
  background: #3156a3;
  color: #fff;

  &:hover:not(:disabled) {
    background: #274886;
  }
}

.plan-help {
  margin: 7px 0 0;
  color: #98a2b3;
  font-size: 9px;
  line-height: 1.45;
}

.billing-card {
  padding: 18px 19px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
}

.card-heading {
  margin-bottom: 12px;

  h2 {
    margin: 3px 0 0;
    color: #172033;
    font-size: 16px;
    font-weight: 720;
  }

  p {
    margin: 4px 0 0;
    color: #98a2b3;
    font-size: 10px;
  }
}

.empty-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 130px;
  color: #98a2b3;
  font-size: 11px;
  text-align: center;

  > .iconify {
    font-size: 24px;
    color: #b4bdcb;
  }

  h3 {
    margin: 0;
    color: #344054;
    font-size: 14px;
  }

  p {
    margin: 0;
    font-size: 10px;
  }
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid #eef0f4;
  border-radius: 9px;
}

.billing-table {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;

  th,
  td {
    padding: 9px 11px;
    border-bottom: 1px solid #f1f4f8;
    text-align: left;
    font-size: 10px;
    white-space: nowrap;
  }

  th {
    background: #f8fafc;
    color: #8b93a5;
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  td {
    color: #667085;
  }

  td strong {
    display: block;
    color: #344054;
    font-size: 11px;
    font-weight: 650;
  }

  td small {
    color: #98a2b3;
    font-size: 9px;
  }

  tbody tr:last-child td {
    border-bottom: 0;
  }
}

.table-money {
  color: #172033 !important;
  font-weight: 700;
}

.history-status {
  display: inline-block;
  padding: 4px 8px;
  border-radius: 20px;
  font-size: 9px;
  font-weight: 700;
}

.history-succeeded { background: #ecfdf3; color: #027a48; }
.history-pending { background: #fff7e6; color: #9a6700; }
.history-failed { background: #fef2f2; color: #b91c1c; }
.history-expired { background: #f2f4f7; color: #667085; }
.history-cancelled { background: #f2f4f7; color: #667085; }
.history-requires_review { background: #f4f0ff; color: #6941c6; }

.billing-footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-top: 15px;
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

.billing-state {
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
  text-align: center;

  p {
    margin: 0;
    color: #667085;
    font-size: 11px;
  }

  h2 {
    margin: 0;
    color: #172033;
    font-size: 18px;
  }
}

.billing-spinner {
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

@media (max-width: 1100px) {
  .plans-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .page-heading,
  .current-card {
    flex-direction: column;
  }

  .current-staff-box {
    align-items: flex-start;
  }

  .plans-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .billing-footer {
    flex-direction: column;
    gap: 5px;
  }

  .pending-banner {
    flex-wrap: wrap;
  }
}
</style>
