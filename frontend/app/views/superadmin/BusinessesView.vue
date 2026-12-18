<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import useSuperAdminService from '~/services/superadmin/superadmin.service'
import BaseDataTable from '@components/data-table/BaseDataTable.vue'
import BasePagination from '@components/data-table/BasePagination.vue'
import type {
  SuperAdminBusiness,
  SuperAdminBusinessFilters,
  SuperAdminPlan,
  SuperAdminSubscriptionStatus,
} from '~/types/superadmin'
import { getApiErrorMessage } from '@utils/api-error'

const service = useSuperAdminService()
const route = useRoute()
const router = useRouter()

const businesses = ref<SuperAdminBusiness[]>([])
const plans = ref<SuperAdminPlan[]>([])
const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')

const search = ref('')
const statusFilter = ref<NonNullable<SuperAdminBusinessFilters['subscriptionStatus']>>('all')
const planFilter = ref('')
const page = ref(1)
const limit = ref(10)
const total = ref(0)

let requestId = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined

const showModal = ref(false)
const selectedBusiness = ref<SuperAdminBusiness | null>(null)
const saving = ref(false)
const formError = ref('')

const form = reactive({
  planId: '',
  status: 'active' as 'active' | 'inactive',
  endsAt: '',
  notes: '',
})

const statusMeta: Record<
  SuperAdminSubscriptionStatus,
  { label: string; tone: string }
> = {
  active: { label: 'Active', tone: 'active' },
  none: { label: 'No plan', tone: 'none' },
  inactive: { label: 'Inactive', tone: 'inactive' },
  expired: { label: 'Expired', tone: 'expired' },
}

const statusOptions = [
  { value: 'all', label: 'All subscription states' },
  { value: 'active', label: 'Active' },
  { value: 'none', label: 'No plan' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'expired', label: 'Expired' },
] as const

const selectedPlan = computed(
  () => plans.value.find(plan => plan.id === form.planId) ?? null,
)

const selectablePlans = computed(() =>
  plans.value.filter(
    plan =>
      plan.isActive ||
      plan.id === selectedBusiness.value?.subscription.planId,
  ),
)

const staffOverLimit = computed(() => {
  if (!selectedBusiness.value || !selectedPlan.value) return false

  return (
    selectedPlan.value.staffLimit !== null &&
    selectedBusiness.value.subscription.staffCount > selectedPlan.value.staffLimit
  )
})

async function loadPlans() {
  try {
    plans.value = await service.getPlans({ status: 'all' })
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load subscription plans for assignment.',
    )
  }
}

async function loadBusinesses() {
  const currentRequestId = ++requestId
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await service.getBusinesses({
      search: search.value.trim(),
      subscriptionStatus: statusFilter.value,
      ...(planFilter.value ? { planId: planFilter.value } : {}),
      page: page.value,
      limit: limit.value,
    })

    if (currentRequestId !== requestId) return

    businesses.value = result.items
    total.value = result.pagination.total
  } catch (error) {
    if (currentRequestId !== requestId) return

    businesses.value = []
    total.value = 0
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load businesses.',
    )
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

function resetAndLoad() {
  if (page.value !== 1) {
    page.value = 1
  } else {
    void loadBusinesses()
  }
}

function openManage(business: SuperAdminBusiness) {
  selectedBusiness.value = business
  formError.value = ''

  const currentPlanId = business.subscription.planId
  const currentPlanExists = plans.value.some(plan => plan.id === currentPlanId)
  const defaultPlan = plans.value.find(plan => plan.isActive) ?? plans.value[0]

  form.planId = currentPlanExists ? currentPlanId! : defaultPlan?.id ?? ''
  form.status = business.subscription.status === 'inactive' ? 'inactive' : 'active'
  form.endsAt =
    business.subscription.status === 'expired'
      ? ''
      : toDateInput(business.subscription.endsAt)
  form.notes = business.subscription.notes ?? ''
  showModal.value = true
}

function closeModal() {
  if (saving.value) return

  showModal.value = false
  selectedBusiness.value = null
  formError.value = ''

  if (route.query.business) {
    router.replace({ query: { ...route.query, business: undefined } })
  }
}

async function submitSubscription() {
  const business = selectedBusiness.value
  if (!business || saving.value) return

  formError.value = ''
  successMessage.value = ''

  if (!form.planId) {
    formError.value = 'Select a subscription plan for this business.'
    return
  }

  if (form.endsAt) {
    const today = new Date().toISOString().slice(0, 10)
    if (form.endsAt < today) {
      formError.value = 'End date must be in the future, or leave it blank.'
      return
    }
  }

  saving.value = true

  try {
    await service.assignSubscription(business.id, {
      planId: form.planId,
      status: form.status,
      endsAt: form.endsAt || null,
      notes: form.notes.trim() || null,
    })

    showModal.value = false
    selectedBusiness.value = null
    successMessage.value = `Subscription for ${business.name} updated successfully.`

    if (route.query.business) {
      router.replace({ query: { ...route.query, business: undefined } })
    }

    await loadBusinesses()
  } catch (error) {
    formError.value = getApiErrorMessage(
      error,
      'Unable to update this business subscription.',
    )
  } finally {
    saving.value = false
  }
}

function toDateInput(value: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}

function formatMoney(value: number, currency: 'USD' | 'KHR') {
  const digits = currency === 'USD' ? 2 : 0
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)} ${currency}`
}

function planPrice(plan: SuperAdminPlan) {
  return `${formatMoney(plan.price, plan.currency)} / ${
    plan.billingCycle === 'yearly' ? 'year' : 'month'
  }`
}

function staffLabel(plan: SuperAdminPlan | null) {
  if (!plan) return '—'
  if (plan.staffLimit === null) return 'Unlimited'
  if (plan.staffLimit === 0) return 'No staff'
  return `${plan.staffLimit} ${plan.staffLimit === 1 ? 'seat' : 'seats'}`
}

function formatDate(value: string | null) {
  if (!value) return '—'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function formatJoined(value: string) {
  return formatDate(value)
}

watch([page, limit], () => {
  void loadBusinesses()
})

watch([statusFilter, planFilter], resetAndLoad)

watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer)

  searchTimer = setTimeout(resetAndLoad, 300)
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

onMounted(async () => {
  await Promise.all([loadPlans(), loadBusinesses()])

  const requestedBusinessId =
    typeof route.query.business === 'string' ? route.query.business : ''

  if (requestedBusinessId) {
    try {
      const business = await service.getBusiness(requestedBusinessId)
      openManage(business)
    } catch {
      // Ignore an unknown/stale query reference; the list is still usable.
    }
  }
})
</script>

<template>
  <div class="superadmin-view">
    <header class="admin-page-heading">
      <div>
        <span class="eyebrow">Business subscriptions</span>
        <h1>Businesses</h1>
        <p>
          Assign subscription plans, control module access, and manage staff
          seat limits for each business.
        </p>
      </div>

      <button
        type="button"
        class="admin-refresh-button"
        :disabled="loading"
        @click="loadBusinesses"
      >
        <Icon name="lucide:refresh-cw" :class="{ spinning: loading }" />
        {{ loading ? 'Refreshing...' : 'Refresh' }}
      </button>
    </header>

    <div class="privacy-banner">
      <span class="privacy-icon"><Icon name="lucide:shield-check" /></span>
      <div>
        <strong>Subscription access only</strong>
        <p>
          You can manage plans and seat limits here. Super Admins cannot view
          or change a business's sales, products, customers, or inventory.
        </p>
      </div>
    </div>

    <div v-if="successMessage" class="admin-alert alert-success" role="status">
      <Icon name="lucide:circle-check" />
      <span class="admin-alert-message">{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="successMessage = ''">×</button>
    </div>

    <div v-if="errorMessage" class="admin-alert alert-error" role="alert">
      <Icon name="lucide:triangle-exclamation-point" />
      <span class="admin-alert-message">{{ errorMessage }}</span>
      <button type="button" aria-label="Retry" @click="loadBusinesses">Retry</button>
    </div>

    <section class="filter-bar">
      <div class="search-box">
        <Icon name="lucide:search" />
        <input
          v-model="search"
          type="search"
          placeholder="Search business or owner..."
          aria-label="Search businesses"
        >
      </div>

      <select v-model="statusFilter" aria-label="Filter by subscription status">
        <option
          v-for="option in statusOptions"
          :key="option.value"
          :value="option.value"
        >
          {{ option.label }}
        </option>
      </select>

      <select v-model="planFilter" aria-label="Filter by plan">
        <option value="">All plans</option>
        <option v-for="plan in plans" :key="plan.id" :value="plan.id">
          {{ plan.name }}
        </option>
      </select>
    </section>

    <BaseDataTable
      min-width="1120px"
      :loading="loading"
      :empty="!loading && !errorMessage && businesses.length === 0"
      empty-title="No businesses found"
      empty-message="Try a different search, subscription state, or plan filter."
    >
      <thead>
        <tr>
          <th>Business</th>
          <th>Owner</th>
          <th>Current plan</th>
          <th>Access</th>
          <th>Staff seats</th>
          <th>Ends</th>
          <th>Action</th>
        </tr>
      </thead>

      <tbody>
        <tr v-for="business in businesses" :key="business.id">
          <td>
            <div class="business-cell">
              <span class="business-avatar">
                <img
                  v-if="business.logoUrl"
                  :src="business.logoUrl"
                  :alt="`${business.name} logo`"
                >
                <template v-else>
                  {{ business.name.charAt(0).toUpperCase() }}
                </template>
              </span>
              <div>
                <strong>{{ business.name }}</strong>
                <small>Joined {{ formatJoined(business.createdAt) }}</small>
              </div>
            </div>
          </td>

          <td>
            <div class="owner-cell">
              <strong>
                {{ business.owner
                  ? `${business.owner.firstName} ${business.owner.lastName}`
                  : 'Owner unavailable' }}
              </strong>
              <small>{{ business.owner?.email || 'No email' }}</small>
            </div>
          </td>

          <td>
            <div class="plan-cell">
              <strong>{{ business.subscription.planName || 'No plan' }}</strong>
              <small v-if="business.subscription.planName">
                {{ business.subscription.price !== null
                  ? formatMoney(
                    business.subscription.price,
                    business.subscription.currency || 'USD',
                  )
                  : ''
                }}
                / {{ business.subscription.billingCycle === 'yearly' ? 'year' : 'month' }}
              </small>
              <small v-else>No subscription assigned</small>
            </div>
          </td>

          <td>
            <span
              class="subscription-badge"
              :class="`sub-${business.subscription.status}`"
            >
              {{ statusMeta[business.subscription.status].label }}
            </span>
          </td>

          <td>
            <div class="staff-cell">
              <strong>
                {{ business.subscription.staffCount }}
                <small v-if="business.subscription.planName">
                  / {{ business.subscription.staffLimit === null
                    ? '∞'
                    : business.subscription.staffLimit }}
                </small>
              </strong>
              <small v-if="business.subscription.planName">
                {{ business.subscription.staffLimit === null
                  ? 'Unlimited seats'
                  : business.subscription.staffLimit === 1
                    ? 'staff seat'
                    : 'staff seats' }}
              </small>
              <small v-else>No plan limit</small>
            </div>
          </td>

          <td class="end-date-cell">
            {{ formatDate(business.subscription.endsAt) }}
          </td>

          <td>
            <button
              type="button"
              class="manage-button"
              @click="openManage(business)"
            >
              <Icon name="lucide:sliders-horizontal" />
              Manage
            </button>
          </td>
        </tr>
      </tbody>
    </BaseDataTable>

    <BasePagination
      v-model:page="page"
      v-model:page-size="limit"
      :total-items="total"
    />

    <Teleport to="body">
      <div v-if="showModal" class="sa-modal-overlay" @click.self="closeModal">
        <section
          class="sa-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="subscription-modal-title"
        >
          <header class="sa-modal-header">
            <div>
              <span class="modal-eyebrow">Billing access</span>
              <h3 id="subscription-modal-title">Manage subscription</h3>
            </div>
            <button
              type="button"
              class="modal-close"
              :disabled="saving"
              aria-label="Close subscription form"
              @click="closeModal"
            >
              ×
            </button>
          </header>

          <div v-if="selectedBusiness" class="selected-business">
            <span class="business-avatar">
              {{ selectedBusiness.name.charAt(0).toUpperCase() }}
            </span>
            <div>
              <strong>{{ selectedBusiness.name }}</strong>
              <small>
                {{ selectedBusiness.owner?.firstName }}
                {{ selectedBusiness.owner?.lastName }}
                · {{ selectedBusiness.owner?.email }}
              </small>
            </div>
            <span class="selected-business-count">
              {{ selectedBusiness.subscription.staffCount }} staff
            </span>
          </div>

          <div class="modal-privacy-note">
            <Icon name="lucide:shield-check" />
            Access management only — Super Admins cannot open this business's
            POS data.
          </div>

          <div v-if="!plans.length" class="no-plans-note">
            <p>Create a subscription plan first before assigning access.</p>
            <NuxtLink to="/superadmin/plans">Create a plan</NuxtLink>
          </div>

          <form v-else class="subscription-form" @submit.prevent="submitSubscription">
            <label class="form-field">
              <span>Subscription plan</span>
              <select v-model="form.planId" required :disabled="saving">
                <option value="" disabled>Select a plan</option>
                <option
                  v-for="plan in selectablePlans"
                  :key="plan.id"
                  :value="plan.id"
                >
                  {{ plan.name }} — {{ planPrice(plan) }}
                  {{ plan.isActive ? '' : ' (Inactive)' }}
                </option>
              </select>
            </label>

            <div v-if="selectedPlan" class="plan-preview">
              <div class="plan-preview-icon">
                <Icon name="lucide:credit-card" />
              </div>
              <div class="plan-preview-copy">
                <strong>{{ selectedPlan.name }}</strong>
                <p>
                  {{ selectedPlan.description || 'No description for this plan.' }}
                </p>
                <div class="preview-modules">
                  <span v-for="moduleKey in selectedPlan.modules" :key="moduleKey">
                    {{ moduleKey }}
                  </span>
                </div>
                <small>
                  Staff limit: {{ staffLabel(selectedPlan) }} ·
                  {{ selectedPlan.subscriberCount }}
                  {{ selectedPlan.subscriberCount === 1 ? 'business' : 'businesses' }}
                  on this plan
                </small>
              </div>
            </div>

            <div class="form-grid">
              <label class="form-field">
                <span>Subscription status</span>
                <select v-model="form.status" :disabled="saving">
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>

              <label class="form-field">
                <span>End date <small>(optional)</small></span>
                <input
                  v-model="form.endsAt"
                  type="date"
                  :disabled="saving"
                >
              </label>
            </div>

            <p v-if="staffOverLimit" class="over-limit-note">
              <Icon name="lucide:triangle-exclamation-point" />
              This business has {{ selectedBusiness?.subscription.staffCount }}
              staff accounts but the selected plan allows
              {{ selectedPlan?.staffLimit }}. New staff additions will be
              blocked until it fits the plan.
            </p>

            <label class="form-field">
              <span>Internal notes <small>(not shown to the business)</small></span>
              <textarea
                v-model="form.notes"
                rows="2"
                maxlength="500"
                placeholder="Optional internal note about this subscription..."
                :disabled="saving"
              />
            </label>

            <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

            <div class="form-actions">
              <button type="submit" class="admin-primary" :disabled="saving">
                {{ saving ? 'Saving...' : 'Save Subscription' }}
              </button>
              <button
                type="button"
                class="admin-secondary"
                :disabled="saving"
                @click="closeModal"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.superadmin-view {
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
}

.admin-page-heading {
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
    max-width: 730px;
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

.privacy-banner {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px 13px;
  margin-bottom: 14px;
  border: 1px solid #dce6f9;
  border-radius: 10px;
  background: #f7faff;

  strong {
    color: #3156a3;
    font-size: 11px;
    font-weight: 700;
  }

  p {
    margin: 3px 0 0;
    color: #667085;
    font-size: 10px;
    line-height: 1.55;
  }
}

.privacy-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: #e8f0ff;
  color: #3156a3;
  font-size: 15px;
}

.admin-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px 12px;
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

.admin-alert-message {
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

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px;
  margin-bottom: 14px;
  border: 1px solid #e8ecf2;
  border-radius: 12px;
  background: #fff;
}

.search-box {
  position: relative;
  flex: 1 1 260px;
  max-width: 430px;

  > .iconify {
    position: absolute;
    top: 50%;
    left: 11px;
    color: #98a2b3;
    font-size: 15px;
    transform: translateY(-50%);
  }

  input {
    box-sizing: border-box;
    width: 100%;
    height: 36px;
    padding: 0 10px 0 31px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 11px;
    outline: none;

    &:focus {
      border-color: #8da5db;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(49 86 163 / 10%);
    }
  }
}

.filter-bar select {
  box-sizing: border-box;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid #e3e6ee;
  border-radius: 8px;
  background: #fbfcfe;
  color: #344054;
  font: inherit;
  font-size: 11px;
  outline: none;
}

.business-cell,
.owner-cell,
.plan-cell,
.staff-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.business-cell {
  flex-direction: row;
  align-items: center;
  gap: 8px;

  strong {
    overflow: hidden;
    color: #172033;
    font-size: 12px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
  }

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
}

.business-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 31px;
  height: 31px;
  overflow: hidden;
  border-radius: 8px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 12px;
  font-weight: 750;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: #fff;
  }
}

.owner-cell strong,
.plan-cell strong {
  overflow: hidden;
  color: #344054;
  font-size: 11px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.owner-cell small,
.plan-cell small,
.staff-cell small {
  overflow: hidden;
  color: #98a2b3;
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.staff-cell strong {
  color: #344054;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;

  small {
    color: #98a2b3;
    font-size: 10px;
    font-weight: 500;
  }
}

.subscription-badge {
  display: inline-block;
  padding: 4px 8px;
  border-radius: 20px;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}

.sub-active { background: #ecfdf3; color: #027a48; }
.sub-none { background: #f2f4f7; color: #667085; }
.sub-inactive { background: #fff7e6; color: #9a6700; }
.sub-expired { background: #fef2f2; color: #b91c1c; }

.end-date-cell {
  color: #667085 !important;
  font-size: 10px !important;
  white-space: nowrap;
}

.manage-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 29px;
  padding: 0 10px;
  border: 1px solid #dce3ee;
  border-radius: 7px;
  background: #fff;
  color: #3156a3;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
  white-space: nowrap;

  &:hover {
    border-color: #aebedf;
    background: #f7faff;
  }

  > .iconify {
    font-size: 13px;
  }
}

.sa-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgb(15 23 42 / 55%);
  backdrop-filter: blur(2px);
}

.sa-modal {
  width: 100%;
  max-width: 560px;
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  padding: 22px;
  border: 1px solid #e5e7eb;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(0 0 0 / 22%);
}

.sa-modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 13px;

  h3 {
    margin: 4px 0 0;
    color: #172033;
    font-size: 19px;
    font-weight: 750;
  }
}

.modal-eyebrow {
  color: #3156a3;
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.modal-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 8px;
  background: #f3f4f6;
  color: #475467;
  cursor: pointer;
  font: inherit;
  font-size: 20px;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.selected-business {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  border-radius: 9px;
  background: #f8fafc;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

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

.selected-business-count {
  flex: none;
  color: #667085;
  font-size: 10px;
  font-weight: 650;
  white-space: nowrap;
}

.modal-privacy-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 12px 0;
  padding: 8px 10px;
  border: 1px solid #dce6f9;
  border-radius: 8px;
  background: #f7faff;
  color: #667085;
  font-size: 9px;
  line-height: 1.5;

  > .iconify {
    flex: none;
    margin-top: 1px;
    color: #3156a3;
    font-size: 13px;
  }
}

.no-plans-note {
  padding: 12px;
  border: 1px dashed #cfdaed;
  border-radius: 9px;
  background: #fbfcff;
  color: #667085;
  font-size: 11px;

  p {
    margin: 0 0 5px;
  }

  a {
    color: #3156a3;
    font-weight: 700;
  }
}

.subscription-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 5px;

  > span {
    color: #475467;
    font-size: 10px;
    font-weight: 650;

    small {
      color: #98a2b3;
      font-size: 9px;
      font-weight: 400;
    }
  }

  input,
  select,
  textarea {
    box-sizing: border-box;
    width: 100%;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 11px;
    outline: none;

    &:focus {
      border-color: #8da5db;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(49 86 163 / 10%);
    }

    &:disabled {
      opacity: 0.65;
    }
  }

  input,
  select {
    height: 36px;
    padding: 0 10px;
  }

  textarea {
    min-height: 54px;
    padding: 8px 10px;
    resize: vertical;
  }
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.plan-preview {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px;
  border: 1px solid #e5eaf3;
  border-radius: 9px;
  background: #fbfcff;
}

.plan-preview-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 14px;
}

.plan-preview-copy {
  min-width: 0;
  flex: 1;

  strong {
    color: #344054;
    font-size: 11px;
    font-weight: 700;
  }

  p {
    margin: 3px 0 6px;
    color: #667085;
    font-size: 10px;
    line-height: 1.45;
  }

  small {
    display: block;
    margin-top: 6px;
    color: #98a2b3;
    font-size: 9px;
    line-height: 1.45;
  }
}

.preview-modules {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  span {
    padding: 3px 6px;
    border-radius: 5px;
    background: #eef4ff;
    color: #49669e;
    font-size: 8px;
    font-weight: 650;
    text-transform: capitalize;
  }
}

.over-limit-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 8px 10px;
  border: 1px solid #fedf89;
  border-radius: 8px;
  background: #fffcf5;
  color: #93370d;
  font-size: 10px;
  line-height: 1.5;

  > .iconify {
    flex: none;
    margin-top: 1px;
    font-size: 13px;
  }
}

.form-error {
  margin: 0;
  padding: 9px 10px;
  border: 1px solid #fecdca;
  border-radius: 8px;
  background: #fef3f2;
  color: #b42318;
  font-size: 10px;
  line-height: 1.5;
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.admin-primary,
.admin-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 700;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.admin-primary {
  border: 1px solid #3156a3;
  background: #3156a3;
  color: #fff;

  &:hover:not(:disabled) {
    background: #274886;
  }
}

.admin-secondary {
  border: 1px solid #d9dee9;
  background: #fff;
  color: #475467;

  &:hover:not(:disabled) {
    background: #f8fafc;
  }
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 700px) {
  .admin-page-heading {
    flex-direction: column;
  }

  .form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
