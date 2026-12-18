<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import useSuperAdminService from '~/services/superadmin/superadmin.service'
import type {
  SuperAdminModule,
  SuperAdminPlan,
} from '~/types/superadmin'
import { getApiErrorMessage } from '@utils/api-error'

const service = useSuperAdminService()

const plans = ref<SuperAdminPlan[]>([])
const modules = ref<SuperAdminModule[]>([])
const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')

const search = ref('')
const statusFilter = ref<'all' | 'active' | 'inactive'>('all')

let searchTimer: ReturnType<typeof setTimeout> | undefined

const showForm = ref(false)
const editingPlan = ref<SuperAdminPlan | null>(null)
const saving = ref(false)
const formError = ref('')
const statusActionId = ref<string | null>(null)

const form = reactive({
  name: '',
  description: '',
  price: 0,
  currency: 'USD' as 'USD' | 'KHR',
  billingCycle: 'monthly' as 'monthly' | 'yearly',
  modules: [] as string[],
  isActive: true,
})
const staffLimitInput = ref('')

const formTitle = computed(() =>
  editingPlan.value ? 'Edit subscription plan' : 'Create subscription plan',
)

const moduleByKey = computed(
  () =>
    new Map(
      modules.value.map(module => [module.key, module] as const),
    ),
)

function moduleLabel(key: string) {
  return moduleByKey.value.get(key)?.label || key
}

function moduleIcon(key: string) {
  return `lucide:${moduleByKey.value.get(key)?.icon || 'box'}`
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

function staffLimitLabel(limit: number | null) {
  if (limit === null) return 'Unlimited'
  if (limit === 0) return 'No staff'
  return `${limit} ${limit === 1 ? 'seat' : 'seats'}`
}

async function loadModules() {
  try {
    modules.value = await service.getModuleCatalog()
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load the module catalog.',
    )
  }
}

async function loadPlans() {
  loading.value = true
  errorMessage.value = ''

  try {
    plans.value = await service.getPlans({
      search: search.value.trim(),
      status: statusFilter.value,
    })
  } catch (error) {
    plans.value = []
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load subscription plans.',
    )
  } finally {
    loading.value = false
  }
}

function resetForm() {
  form.name = ''
  form.description = ''
  form.price = 0
  form.currency = 'USD'
  form.billingCycle = 'monthly'
  form.modules = modules.value.length ? [modules.value[0]!.key] : []
  form.isActive = true
  staffLimitInput.value = ''
  formError.value = ''
}

function openCreate() {
  editingPlan.value = null
  resetForm()
  showForm.value = true
  successMessage.value = ''
}

function openEdit(plan: SuperAdminPlan) {
  editingPlan.value = plan
  form.name = plan.name
  form.description = plan.description
  form.price = plan.price
  form.currency = plan.currency
  form.billingCycle = plan.billingCycle
  form.modules = [...plan.modules]
  form.isActive = plan.isActive
  staffLimitInput.value = plan.staffLimit === null ? '' : String(plan.staffLimit)
  formError.value = ''
  showForm.value = true
  successMessage.value = ''
}

function closeForm() {
  if (saving.value) return
  showForm.value = false
  editingPlan.value = null
  formError.value = ''
}

function toggleModule(key: string) {
  if (form.modules.includes(key)) {
    form.modules = form.modules.filter(module => module !== key)
  } else {
    form.modules = [...form.modules, key]
  }
}

async function submitPlan() {
  if (saving.value) return

  formError.value = ''
  successMessage.value = ''

  if (form.name.trim().length < 2) {
    formError.value = 'Plan name must be at least 2 characters.'
    return
  }

  if (!Number.isFinite(Number(form.price)) || Number(form.price) < 0) {
    formError.value = 'Please enter a valid non-negative price.'
    return
  }

  if (!form.modules.length) {
    formError.value = 'Select at least one module for this plan.'
    return
  }

  let staffLimit: number | null = null
  const rawLimit = String(staffLimitInput.value ?? '').trim()

  if (rawLimit !== '') {
    const parsed = Number(rawLimit)

    if (!Number.isInteger(parsed) || parsed < 0) {
      formError.value = 'Staff limit must be a whole number or left blank.'
      return
    }

    staffLimit = parsed
  }

  saving.value = true

  try {
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      currency: form.currency,
      billingCycle: form.billingCycle,
      modules: [...form.modules],
      staffLimit,
      isActive: form.isActive,
    }

    if (editingPlan.value) {
      await service.updatePlan(editingPlan.value.id, payload)
      successMessage.value = 'Subscription plan updated successfully.'
    } else {
      await service.createPlan(payload)
      successMessage.value = 'Subscription plan created successfully.'
    }

    showForm.value = false
    editingPlan.value = null
    await loadPlans()
  } catch (error) {
    formError.value = getApiErrorMessage(
      error,
      'Unable to save this subscription plan.',
    )
  } finally {
    saving.value = false
  }
}

async function togglePlan(plan: SuperAdminPlan) {
  if (statusActionId.value) return

  statusActionId.value = plan.id
  errorMessage.value = ''
  successMessage.value = ''

  try {
    await service.updatePlan(plan.id, { isActive: !plan.isActive })
    successMessage.value = plan.isActive
      ? `"${plan.name}" was deactivated.`
      : `"${plan.name}" is active again.`
    await loadPlans()
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to update this plan.',
    )
  } finally {
    statusActionId.value = null
  }
}

function clearFilters() {
  search.value = ''
  statusFilter.value = 'all'
}

watch(statusFilter, () => {
  void loadPlans()
})

watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer)

  searchTimer = setTimeout(() => {
    void loadPlans()
  }, 300)
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

onMounted(async () => {
  await Promise.all([loadModules(), loadPlans()])
})
</script>

<template>
  <div class="superadmin-view">
    <header class="admin-page-heading">
      <div>
        <span class="eyebrow">Subscription builder</span>
        <h1>Subscription plans</h1>
        <p>
          Create flexible POS plans with the modules and staff seats each
          business gets.
        </p>
      </div>

      <button type="button" class="admin-primary" @click="openCreate">
        <Icon name="lucide:plus" />
        Create Plan
      </button>
    </header>

    <div v-if="successMessage" class="admin-alert alert-success" role="status">
      <Icon name="lucide:circle-check" />
      <span class="admin-alert-message">{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="successMessage = ''">×</button>
    </div>

    <div v-if="errorMessage" class="admin-alert alert-error" role="alert">
      <Icon name="lucide:triangle-exclamation-point" />
      <span class="admin-alert-message">{{ errorMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="errorMessage = ''">×</button>
    </div>

    <section class="filter-bar">
      <div class="search-box">
        <Icon name="lucide:search" />
        <input
          v-model="search"
          type="search"
          placeholder="Search plans..."
          aria-label="Search subscription plans"
        >
      </div>

      <div class="status-tabs" role="group" aria-label="Filter plans by status">
        <button
          type="button"
          :class="{ active: statusFilter === 'all' }"
          @click="statusFilter = 'all'"
        >
          All
        </button>
        <button
          type="button"
          :class="{ active: statusFilter === 'active' }"
          @click="statusFilter = 'active'"
        >
          Active
        </button>
        <button
          type="button"
          :class="{ active: statusFilter === 'inactive' }"
          @click="statusFilter = 'inactive'"
        >
          Inactive
        </button>
      </div>
    </section>

    <div v-if="loading && !plans.length" class="admin-state" role="status">
      <span class="admin-spinner" />
      <p>Loading subscription plans...</p>
    </div>

    <section v-else-if="!plans.length" class="empty-state">
      <span class="empty-icon"><Icon name="lucide:credit-card" /></span>
      <h2>No subscription plans yet</h2>
      <p>
        Build your first plan with selected modules, a monthly or yearly price,
        and a staff seat limit.
      </p>
      <button type="button" class="admin-primary" @click="openCreate">
        <Icon name="lucide:plus" />
        Create your first plan
      </button>
      <button
        v-if="search || statusFilter !== 'all'"
        type="button"
        class="text-button"
        @click="clearFilters"
      >
        Clear filters
      </button>
    </section>

    <section v-else class="plans-grid">
      <article
        v-for="plan in plans"
        :key="plan.id"
        class="plan-card"
        :class="{ 'plan-card-inactive': !plan.isActive }"
      >
        <div class="plan-card-header">
          <span class="plan-card-icon">
            <Icon name="lucide:credit-card" />
          </span>

          <span class="plan-status" :class="{ active: plan.isActive }">
            <span />
            {{ plan.isActive ? 'Active' : 'Inactive' }}
          </span>
        </div>

        <h2>{{ plan.name }}</h2>
        <p class="plan-description">
          {{ plan.description || 'No description added for this plan.' }}
        </p>

        <div class="plan-price">
          <strong>{{ formatMoney(plan.price, plan.currency) }}</strong>
          <span>/ {{ plan.billingCycle === 'yearly' ? 'year' : 'month' }}</span>
        </div>

        <div class="plan-facts">
          <div>
            <span>Modules</span>
            <strong>{{ plan.modules.length }}</strong>
          </div>
          <div>
            <span>Staff limit</span>
            <strong>{{ staffLimitLabel(plan.staffLimit) }}</strong>
          </div>
          <div>
            <span>Subscribers</span>
            <strong>{{ plan.subscriberCount }}</strong>
          </div>
        </div>

        <div class="module-chips">
          <span
            v-for="moduleKey in plan.modules"
            :key="moduleKey"
            class="module-chip"
          >
            <Icon :name="moduleIcon(moduleKey)" />
            {{ moduleLabel(moduleKey) }}
          </span>
        </div>

        <div class="plan-card-actions">
          <button type="button" class="small-action" @click="openEdit(plan)">
            <Icon name="lucide:pencil" />
            Edit plan
          </button>

          <button
            type="button"
            class="small-action"
            :class="plan.isActive ? 'small-action-danger' : 'small-action-success'"
            :disabled="statusActionId === plan.id"
            @click="togglePlan(plan)"
          >
            {{ statusActionId === plan.id
              ? 'Saving...'
              : plan.isActive ? 'Deactivate' : 'Activate' }}
          </button>
        </div>
      </article>
    </section>

    <p v-if="plans.length" class="plans-footnote">
      Showing {{ plans.length }} {{ plans.length === 1 ? 'plan' : 'plans' }}.
      Inactive plans cannot be assigned to new businesses.
    </p>

    <Teleport to="body">
      <div v-if="showForm" class="sa-modal-overlay" @click.self="closeForm">
        <section class="sa-modal" role="dialog" aria-modal="true" aria-labelledby="plan-form-title">
          <header class="sa-modal-header">
            <div>
              <span class="modal-eyebrow">Dynamic subscription</span>
              <h3 id="plan-form-title">{{ formTitle }}</h3>
            </div>
            <button
              type="button"
              class="modal-close"
              :disabled="saving"
              aria-label="Close plan form"
              @click="closeForm"
            >
              ×
            </button>
          </header>

          <form class="plan-form" @submit.prevent="submitPlan">
            <div class="form-grid">
              <label class="form-field form-full">
                <span>Plan name</span>
                <input
                  v-model="form.name"
                  type="text"
                  maxlength="80"
                  placeholder="e.g. Starter POS"
                  required
                  :disabled="saving"
                >
              </label>

              <label class="form-field form-full">
                <span>Description</span>
                <textarea
                  v-model="form.description"
                  rows="2"
                  maxlength="500"
                  placeholder="What does this plan include?"
                  :disabled="saving"
                />
              </label>

              <label class="form-field">
                <span>Price</span>
                <input
                  v-model.number="form.price"
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  required
                  :disabled="saving"
                >
              </label>

              <label class="form-field">
                <span>Currency</span>
                <select v-model="form.currency" :disabled="saving">
                  <option value="USD">USD</option>
                  <option value="KHR">KHR</option>
                </select>
              </label>

              <label class="form-field">
                <span>Billing cycle</span>
                <select v-model="form.billingCycle" :disabled="saving">
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </label>

              <label class="form-field">
                <span>Staff account limit</span>
                <input
                  v-model="staffLimitInput"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Unlimited"
                  :disabled="saving"
                >
                <small>Leave blank for unlimited staff seats.</small>
              </label>
            </div>

            <div class="module-picker">
              <div class="module-picker-head">
                <span>Included modules</span>
                <small>{{ form.modules.length }} selected</small>
              </div>

              <div class="module-grid">
                <button
                  v-for="module in modules"
                  :key="module.key"
                  type="button"
                  class="module-option"
                  :class="{ selected: form.modules.includes(module.key) }"
                  :aria-pressed="form.modules.includes(module.key)"
                  @click="toggleModule(module.key)"
                >
                  <span class="module-option-icon">
                    <Icon :name="`lucide:${module.icon}`" />
                  </span>
                  <span class="module-option-copy">
                    <strong>{{ module.label }}</strong>
                    <small>{{ module.description }}</small>
                  </span>
                  <span class="module-option-check">
                    <Icon v-if="form.modules.includes(module.key)" name="lucide:check" />
                  </span>
                </button>
              </div>
            </div>

            <label class="active-check">
              <input v-model="form.isActive" type="checkbox" :disabled="saving">
              <span>
                <strong>Plan is available for assignment</strong>
                <small>Inactive plans stay visible but are not available to new businesses.</small>
              </span>
            </label>

            <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

            <div class="form-actions">
              <button type="submit" class="admin-primary" :disabled="saving">
                {{ saving
                  ? 'Saving...'
                  : editingPlan ? 'Save Changes' : 'Create Subscription Plan' }}
              </button>
              <button
                type="button"
                class="admin-secondary"
                :disabled="saving"
                @click="closeForm"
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
  max-width: 1500px;
  margin: 0 auto;
}

.admin-page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 20px;

  h1 {
    margin: 5px 0 6px;
    color: #172033;
    font-size: clamp(25px, 2.7vw, 31px);
    font-weight: 760;
    letter-spacing: -0.8px;
  }

  p {
    max-width: 720px;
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

.admin-primary,
.admin-secondary {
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

.admin-alert {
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
  margin-bottom: 16px;
  border: 1px solid #e8ecf2;
  border-radius: 12px;
  background: #fff;
}

.search-box {
  position: relative;
  flex: 1 1 260px;
  max-width: 380px;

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

.status-tabs {
  display: inline-flex;
  gap: 3px;
  padding: 3px;
  border-radius: 8px;
  background: #f4f6fa;

  button {
    min-height: 30px;
    padding: 0 11px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #667085;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;

    &.active {
      background: #fff;
      color: #3156a3;
      box-shadow: 0 1px 4px rgb(16 24 40 / 10%);
    }
  }
}

.plans-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: start;
  gap: 14px;
}

.plan-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 17px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 6px 20px -18px rgb(16 24 40 / 30%);
}

.plan-card-inactive {
  background: #fbfcfe;
}

.plan-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 11px;
}

.plan-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 33px;
  height: 33px;
  border-radius: 9px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 16px;
}

.plan-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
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

  &.active {
    background: #ecfdf3;
    color: #027a48;
  }
}

.plan-card h2 {
  margin: 0;
  color: #172033;
  font-size: 16px;
  font-weight: 720;
}

.plan-description {
  min-height: 32px;
  margin: 6px 0 13px;
  color: #667085;
  font-size: 11px;
  line-height: 1.55;
}

.plan-price {
  display: flex;
  align-items: baseline;
  gap: 5px;
  margin-bottom: 13px;

  strong {
    color: #172033;
    font-size: 24px;
    font-weight: 760;
    letter-spacing: -0.5px;
  }

  span {
    color: #98a2b3;
    font-size: 11px;
  }
}

.plan-facts {
  display: grid;
  grid-template-columns: 0.8fr 1.2fr 1fr;
  gap: 8px;
  padding: 10px 0;
  border-top: 1px solid #eef0f4;
  border-bottom: 1px solid #eef0f4;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  span {
    color: #98a2b3;
    font-size: 9px;
  }

  strong {
    overflow: hidden;
    color: #344054;
    font-size: 11px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.module-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 12px 0 14px;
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
    font-size: 12px;
    color: #6685bf;
  }
}

.plan-card-actions {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid #eef0f4;
}

.small-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 0;
  border: 0;
  background: none;
  color: #3156a3;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 700;

  &:hover:not(:disabled) {
    text-decoration: underline;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  > .iconify {
    font-size: 13px;
  }
}

.small-action-danger { color: #b42318; }
.small-action-success { color: #027a48; }

.plans-footnote {
  margin: 15px 0 0;
  color: #98a2b3;
  font-size: 10px;
}

.empty-state,
.admin-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 330px;
  padding: 30px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  text-align: center;

  h2 {
    margin: 12px 0 6px;
    color: #172033;
    font-size: 18px;
  }

  p {
    max-width: 440px;
    margin: 0 0 16px;
    color: #667085;
    font-size: 12px;
    line-height: 1.6;
  }
}

.admin-state p {
  margin: 0;
}

.admin-spinner {
  width: 27px;
  height: 27px;
  margin-bottom: 8px;
  border: 3px solid #e5eaf1;
  border-top-color: #3156a3;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 55px;
  height: 55px;
  border-radius: 15px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 26px;
}

.text-button {
  margin-top: 9px;
  border: 0;
  background: none;
  color: #3156a3;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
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
  max-width: 660px;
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
  margin-bottom: 17px;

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

.plan-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 5px;

  > span,
  .module-picker-head > span {
    color: #475467;
    font-size: 10px;
    font-weight: 650;
  }

  input,
  select,
  textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 0 10px;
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
  }

  textarea {
    min-height: 58px;
    padding-top: 8px;
    resize: vertical;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
    line-height: 1.4;
  }
}

.form-full {
  grid-column: 1 / -1;
}

.module-picker-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;

  small {
    color: #98a2b3;
    font-size: 9px;
  }
}

.module-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.module-option {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 9px;
  border: 1px solid #e6eaf1;
  border-radius: 8px;
  background: #fff;
  cursor: pointer;
  font: inherit;
  text-align: left;

  &:hover {
    border-color: #b6c9ed;
  }

  &.selected {
    border-color: #6d8cc9;
    background: #f5f8ff;
  }
}

.module-option-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 27px;
  height: 27px;
  border-radius: 7px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 14px;
}

.module-option-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;

  strong {
    color: #344054;
    font-size: 10px;
    font-weight: 700;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
    line-height: 1.4;
  }
}

.module-option-check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 16px;
  height: 16px;
  border: 1px solid #d9e0eb;
  border-radius: 5px;
  color: #fff;
  font-size: 12px;

  .selected & {
    border-color: #3156a3;
    background: #3156a3;
  }
}

.active-check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 9px 10px;
  border-radius: 8px;
  background: #f8fafc;

  input {
    margin-top: 2px;
    accent-color: #3156a3;
  }

  span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  strong {
    color: #344054;
    font-size: 10px;
    font-weight: 650;
  }

  small {
    color: #98a2b3;
    font-size: 9px;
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

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 1130px) {
  .plans-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .admin-page-heading {
    flex-direction: column;
  }

  .plans-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .form-grid,
  .module-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .form-full {
    grid-column: auto;
  }
}
</style>
