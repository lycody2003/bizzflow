<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { BusinessRole } from '@app-types/role'
import type {
  StaffListFilters,
  StaffMember,
  UpdateStaffInput,
} from '~/types/staff'
import BaseDataTable from '@components/data-table/BaseDataTable.vue'
import BasePagination from '@components/data-table/BasePagination.vue'
import { getApiErrorMessage } from '@utils/api-error'
import useAuthStore from '@stores/auth.store'

const { $staffService, $roleService } = useNuxtApp()
const { business, loadBusiness } = useBusiness()
const authStore = useAuthStore()

const businessId = computed(() => business.value?.id ?? '')

const staff = ref<StaffMember[]>([])
const roles = ref<BusinessRole[]>([])
const loading = ref(false)
const rolesLoading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')

const search = ref('')
const statusFilter = ref<StaffListFilters['status']>('all')
const roleFilter = ref('')
const page = ref(1)
const limit = ref(10)
const total = ref(0)

let requestId = 0
let searchDebounce: ReturnType<typeof setTimeout> | undefined

const activeRoles = computed(() => roles.value.filter(role => role.isActive))
const hasActiveRoles = computed(() => activeRoles.value.length > 0)
const subscription = computed(() => authStore.user.value?.subscription ?? null)
const activeSubscription = computed(() =>
  subscription.value?.status === 'active' ? subscription.value : null,
)
const staffCount = computed(() => subscription.value?.staffCount ?? 0)
const staffLimit = computed(() => activeSubscription.value?.staffLimit ?? null)
const staffLimitReached = computed(
  () => staffLimit.value !== null && staffCount.value >= staffLimit.value,
)
const addStaffTitle = computed(() => {
  if (!hasActiveRoles.value) return 'Create an active role before adding staff'
  if (staffLimitReached.value) {
    return 'Your current plan staff limit has been reached'
  }
  return 'Add a staff member'
})

const statusOptions = [
  { label: 'All statuses', value: 'all' },
  { label: 'Active', value: 'active' },
  { label: 'Inactive', value: 'inactive' },
] as const

const showForm = ref(false)
const editingStaff = ref<StaffMember | null>(null)
const saving = ref(false)
const formError = ref('')

const form = reactive({
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  roleId: '',
})

const staffToDeactivate = ref<StaffMember | null>(null)
const deactivating = ref(false)
const statusActionId = ref<string | null>(null)

const formTitle = computed(() =>
  editingStaff.value ? 'Edit staff account' : 'Add staff member',
)

const selectedRole = computed(() =>
  roles.value.find(role => role.id === form.roleId) ?? null,
)

async function loadRoles() {
  if (!businessId.value) return

  rolesLoading.value = true

  try {
    roles.value = await $roleService.getRoles(businessId.value, {
      status: 'all',
      search: '',
    })
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load roles for staff assignment.',
    )
  } finally {
    rolesLoading.value = false
  }
}

async function loadStaff() {
  if (!businessId.value) {
    staff.value = []
    return
  }

  const currentRequestId = ++requestId
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await $staffService.getStaff(businessId.value, {
      page: page.value,
      limit: limit.value,
      search: search.value.trim(),
      status: statusFilter.value ?? 'all',
      ...(roleFilter.value ? { roleId: roleFilter.value } : {}),
    })

    if (currentRequestId !== requestId) return

    staff.value = result.items
    total.value = result.pagination.total
  } catch (error) {
    if (currentRequestId !== requestId) return

    staff.value = []
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load staff accounts.',
    )
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

function resetForm() {
  form.firstName = ''
  form.lastName = ''
  form.email = ''
  form.password = ''
  form.roleId = activeRoles.value[0]?.id ?? ''
  formError.value = ''
}

function openCreateForm() {
  if (!hasActiveRoles.value) return

  editingStaff.value = null
  resetForm()
  showForm.value = true
  successMessage.value = ''
}

function openEditForm(member: StaffMember) {
  editingStaff.value = member
  form.firstName = member.firstName
  form.lastName = member.lastName
  form.email = member.email
  form.password = ''
  form.roleId = member.roleId
  formError.value = ''
  showForm.value = true
  successMessage.value = ''
}

function closeForm() {
  if (saving.value) return
  showForm.value = false
  editingStaff.value = null
  formError.value = ''
}

async function submitForm() {
  if (saving.value || !businessId.value) return

  saving.value = true
  formError.value = ''
  const editing = editingStaff.value
  const wasEditing = Boolean(editing)

  try {
    if (editing) {
      const payload: UpdateStaffInput = {
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        roleId: form.roleId,
      }

      if (form.password.trim()) {
        payload.password = form.password
      }

      await $staffService.updateStaff(
        editing.id,
        businessId.value,
        payload,
      )

      successMessage.value = 'Staff account updated successfully.'
    } else {
      await $staffService.createStaff({
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        password: form.password,
        roleId: form.roleId,
      })

      successMessage.value =
        'Staff account created. They can now sign in with their email and password.'
    }

    showForm.value = false
    editingStaff.value = null

    if (!wasEditing) {
      try {
        await authStore.fetchCurrentUser()
      } catch {
        // The staff list is still refreshed below if the profile refresh fails.
      }
    }

    await loadStaff()
  } catch (error) {
    formError.value = getApiErrorMessage(
      error,
      'Unable to save the staff account.',
    )
  } finally {
    saving.value = false
  }
}

async function activateStaff(member: StaffMember) {
  if (!businessId.value || statusActionId.value) return

  statusActionId.value = member.id
  errorMessage.value = ''
  successMessage.value = ''

  try {
    await $staffService.activateStaff(member.id, businessId.value)
    successMessage.value = `${member.firstName} ${member.lastName} can now sign in again.`
    await loadStaff()
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to activate this staff account.',
    )
  } finally {
    statusActionId.value = null
  }
}

function askDeactivate(member: StaffMember) {
  staffToDeactivate.value = member
}

async function confirmDeactivate() {
  const member = staffToDeactivate.value

  if (!member || !businessId.value || deactivating.value) return

  deactivating.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    await $staffService.deactivateStaff(member.id, businessId.value)
    staffToDeactivate.value = null
    successMessage.value = `${member.firstName} ${member.lastName} has been deactivated.`
    await loadStaff()
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to deactivate this staff account.',
    )
  } finally {
    deactivating.value = false
  }
}

function roleName(member: StaffMember) {
  return member.role?.name || 'Role unavailable'
}

function formatLastLogin(value: string | null) {
  if (!value) return 'Never signed in'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return 'Never signed in'

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function initials(member: StaffMember) {
  return `${member.firstName.charAt(0)}${member.lastName.charAt(0)}`.toUpperCase()
}

watch([page, limit, statusFilter, roleFilter, businessId], () => {
  void loadStaff()
})

watch(search, () => {
  if (searchDebounce) clearTimeout(searchDebounce)

  searchDebounce = setTimeout(() => {
    if (page.value !== 1) {
      page.value = 1
    } else {
      void loadStaff()
    }
  }, 300)
})

onBeforeUnmount(() => {
  if (searchDebounce) clearTimeout(searchDebounce)
})

onMounted(async () => {
  await loadBusiness()
  await Promise.all([loadRoles(), loadStaff()])
})
</script>

<template>
  <div class="staff-management">
    <div class="staff-toolbar">
      <div class="staff-toolbar-copy">
        <h2>Staff accounts</h2>
        <p>
          Staff sign in with their email and password and only see the
          modules enabled by their role.
        </p>
      </div>

      <button
        type="button"
        class="primary-button"
        :disabled="!hasActiveRoles || rolesLoading || staffLimitReached"
        :title="addStaffTitle"
        @click="openCreateForm"
      >
        <Icon name="lucide:user-plus" />
        Add Staff
      </button>
    </div>

    <div v-if="!rolesLoading && !hasActiveRoles" class="role-warning">
      <Icon name="lucide:shield-exclamation-point" />
      <p>
        No active staff roles are available. Create a role in
        <NuxtLink to="/settings/roles">Settings → Roles</NuxtLink>
        before adding staff.
      </p>
    </div>

    <div v-if="activeSubscription" class="plan-limit-bar">
      <span class="plan-limit-plan">
        <Icon name="lucide:badge-check" />
        {{ activeSubscription.planName }}
      </span>

      <span class="plan-limit-seats">
        {{ staffCount }}
        {{ staffLimit === null ? 'staff · unlimited seats' : `of ${staffLimit} staff seats used` }}
      </span>

      <span v-if="staffLimitReached" class="plan-limit-chip">
        Staff limit reached
      </span>
      <NuxtLink
        v-else-if="staffLimit !== null"
        to="/subscription"
        class="plan-limit-help"
      >
        View plans &amp; upgrade
      </NuxtLink>
    </div>

    <div v-if="successMessage" class="alert alert-success" role="status">
      <Icon name="lucide:circle-check" />
      <span class="alert-message">{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="successMessage = ''">×</button>
    </div>

    <div v-if="errorMessage" class="alert alert-error" role="alert">
      <Icon name="lucide:triangle-exclamation-point" />
      <span class="alert-message">{{ errorMessage }}</span>
      <button type="button" aria-label="Retry" @click="loadStaff">Retry</button>
    </div>

    <div class="filters-row">
      <div class="search-box">
        <Icon name="lucide:search" />
        <input
          v-model="search"
          type="search"
          placeholder="Search staff name or email..."
          aria-label="Search staff"
        >
      </div>

      <select v-model="statusFilter" aria-label="Filter staff by status">
        <option
          v-for="option in statusOptions"
          :key="option.value"
          :value="option.value"
        >
          {{ option.label }}
        </option>
      </select>

      <select v-model="roleFilter" aria-label="Filter staff by role">
        <option value="">All roles</option>
        <option
          v-for="role in roles"
          :key="role.id"
          :value="role.id"
        >
          {{ role.name }}
        </option>
      </select>

      <button
        type="button"
        class="icon-button"
        :disabled="loading"
        aria-label="Refresh staff"
        title="Refresh"
        @click="loadStaff"
      >
        <Icon name="lucide:refresh-cw" />
      </button>
    </div>

    <BaseDataTable
      min-width="860px"
      :loading="loading"
      :empty="!loading && !errorMessage && staff.length === 0"
      empty-title="No staff members found"
      empty-message="Add a staff account and assign a role to get started."
    >
      <thead>
        <tr>
          <th>Staff member</th>
          <th>Role</th>
          <th>Status</th>
          <th>Last sign-in</th>
          <th>Actions</th>
        </tr>
      </thead>

      <tbody>
        <tr v-for="member in staff" :key="member.id">
          <td>
            <div class="staff-identity">
              <span class="staff-avatar">{{ initials(member) }}</span>
              <div>
                <strong>{{ member.firstName }} {{ member.lastName }}</strong>
                <small>{{ member.email }}</small>
              </div>
            </div>
          </td>
          <td>
            <div class="role-cell">
              <strong>{{ roleName(member) }}</strong>
              <small v-if="member.role">
                {{ member.role.permissions.length }}
                {{ member.role.permissions.length === 1 ? 'permission' : 'permissions' }}
                <template v-if="!member.role.isActive">· inactive</template>
              </small>
            </div>
          </td>
          <td>
            <span class="status-badge" :class="`status-${member.status}`">
              <span class="status-dot" />
              {{ member.status }}
            </span>
          </td>
          <td class="last-login-cell">
            {{ formatLastLogin(member.lastLoginAt) }}
          </td>
          <td>
            <div class="row-actions">
              <button
                type="button"
                class="text-action edit-action"
                @click="openEditForm(member)"
              >
                Edit
              </button>

              <button
                v-if="member.status === 'active'"
                type="button"
                class="text-action deactivate-action"
                @click="askDeactivate(member)"
              >
                Deactivate
              </button>

              <button
                v-else
                type="button"
                class="text-action activate-action"
                :disabled="statusActionId === member.id"
                @click="activateStaff(member)"
              >
                {{ statusActionId === member.id ? 'Activating...' : 'Activate' }}
              </button>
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

    <Teleport to="body">
      <div v-if="showForm" class="staff-modal-overlay" @click.self="closeForm">
        <section
          class="staff-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-form-title"
        >
          <div class="modal-heading">
            <div>
              <span class="modal-eyebrow">
                {{ editingStaff ? 'Update access' : 'New team member' }}
              </span>
              <h3 id="staff-form-title">{{ formTitle }}</h3>
            </div>

            <button
              type="button"
              class="modal-close"
              :disabled="saving"
              aria-label="Close staff form"
              @click="closeForm"
            >
              ×
            </button>
          </div>

          <form class="staff-form" @submit.prevent="submitForm">
            <div class="form-grid">
              <label class="form-field">
                <span>First name</span>
                <input
                  v-model="form.firstName"
                  type="text"
                  maxlength="100"
                  autocomplete="given-name"
                  required
                  :disabled="saving"
                >
              </label>

              <label class="form-field">
                <span>Last name</span>
                <input
                  v-model="form.lastName"
                  type="text"
                  maxlength="100"
                  autocomplete="family-name"
                  required
                  :disabled="saving"
                >
              </label>

              <label class="form-field form-full">
                <span>Email address</span>
                <input
                  v-model="form.email"
                  type="email"
                  maxlength="254"
                  autocomplete="email"
                  required
                  :disabled="saving"
                  placeholder="staff@example.com"
                >
              </label>

              <label class="form-field form-full">
                <span>Role</span>
                <select
                  v-model="form.roleId"
                  required
                  :disabled="saving"
                >
                  <option value="" disabled>Select a role</option>
                  <option
                    v-for="role in roles"
                    :key="role.id"
                    :value="role.id"
                    :disabled="!role.isActive"
                  >
                    {{ role.name }}{{ role.isActive ? '' : ' (inactive)' }}
                  </option>
                </select>
                <small v-if="selectedRole?.description">
                  {{ selectedRole.description }}
                </small>
                <small v-if="selectedRole" class="role-permission-note">
                  {{ selectedRole.permissions.length }}
                  {{ selectedRole.permissions.length === 1 ? 'permission' : 'permissions' }}
                  granted by this role
                </small>
              </label>

              <label class="form-field form-full">
                <span>
                  {{ editingStaff ? 'New password (optional)' : 'Password' }}
                </span>
                <input
                  v-model="form.password"
                  type="password"
                  minlength="8"
                  maxlength="72"
                  :autocomplete="editingStaff ? 'new-password' : 'new-password'"
                  :required="!editingStaff"
                  :disabled="saving"
                  placeholder="At least 8 characters"
                >
                <small>
                  {{
                    editingStaff
                      ? 'Leave blank to keep the current password. Setting a new password signs the staff member out everywhere.'
                      : 'Staff will use this password to sign in. Minimum 8 characters.'
                  }}
                </small>
              </label>
            </div>

            <p v-if="formError" class="form-error" role="alert">
              {{ formError }}
            </p>

            <div class="form-actions">
              <button
                type="submit"
                class="primary-button"
                :disabled="saving"
              >
                {{
                  saving
                    ? 'Saving...'
                    : editingStaff
                      ? 'Save Changes'
                      : 'Create Staff Account'
                }}
              </button>

              <button
                type="button"
                class="secondary-button"
                :disabled="saving"
                @click="closeForm"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      </div>

      <div
        v-if="staffToDeactivate"
        class="staff-modal-overlay"
        @click.self="staffToDeactivate = null"
      >
        <section
          class="staff-modal confirm-modal"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="staff-deactivate-title"
        >
          <div class="confirm-icon"><Icon name="lucide:user-x" /></div>
          <h3 id="staff-deactivate-title">Deactivate this staff account?</h3>
          <p>
            <strong>{{ staffToDeactivate.firstName }} {{ staffToDeactivate.lastName }}</strong>
            will no longer be able to sign in. Their sessions will be revoked,
            but their history stays in the business.
          </p>

          <div class="form-actions">
            <button
              type="button"
              class="danger-button"
              :disabled="deactivating"
              @click="confirmDeactivate"
            >
              {{ deactivating ? 'Deactivating...' : 'Yes, deactivate' }}
            </button>

            <button
              type="button"
              class="secondary-button"
              :disabled="deactivating"
              @click="staffToDeactivate = null"
            >
              Keep active
            </button>
          </div>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.staff-management {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.staff-toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;

  h2 {
    margin: 0;
    color: #172033;
    font-size: 19px;
    font-weight: 750;
  }

  p {
    margin: 6px 0 0;
    color: #667085;
    font-size: 12px;
    line-height: 1.6;
  }
}

.staff-toolbar-copy {
  max-width: 680px;
}

.primary-button,
.secondary-button,
.danger-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 40px;
  padding: 9px 15px;
  border-radius: 9px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.primary-button {
  border: 1px solid #2f5bff;
  background: #2f5bff;
  color: #fff;

  &:hover:not(:disabled) {
    background: #1c43d6;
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

.danger-button {
  border: 1px solid #b42318;
  background: #b42318;
  color: #fff;

  &:hover:not(:disabled) {
    background: #912018;
  }
}

.role-warning,
.alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 13px;
  border-radius: 9px;
  font-size: 12px;
  line-height: 1.55;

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
    font-weight: 650;
  }
}

.plan-limit-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  padding: 10px 12px;
  border: 1px solid #dce6f9;
  border-radius: 9px;
  background: #f7faff;
  color: #667085;
  font-size: 11px;
}

.plan-limit-plan {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #2f5bff;
  font-weight: 750;

  > .iconify {
    font-size: 14px;
  }
}

.plan-limit-seats {
  color: #667085;
  font-weight: 600;
}

.plan-limit-chip {
  margin-left: auto;
  padding: 4px 8px;
  border-radius: 20px;
  background: #fef3f2;
  color: #b42318;
  font-weight: 700;
}

.plan-limit-help {
  margin-left: auto;
  color: #667085;
  font-size: 10px;
  text-decoration: none;

  &:hover {
    color: #2f5bff;
    text-decoration: underline;
  }
}

.alert-message {
  flex: 1;
}

.role-warning {
  border: 1px solid #fedf89;
  background: #fffcf5;
  color: #93370d;

  a {
    color: inherit;
    font-weight: 700;
  }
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

.filters-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;

  select {
    box-sizing: border-box;
    min-height: 38px;
    padding: 0 10px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;
  }
}

.search-box {
  position: relative;
  flex: 1 1 260px;
  max-width: 420px;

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
    height: 38px;
    padding: 0 11px 0 32px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;

    &:focus {
      border-color: #a4b9f4;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(47 91 255 / 10%);
    }
  }
}

.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid #e3e6ee;
  border-radius: 8px;
  background: #fff;
  color: #475467;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.staff-identity {
  display: flex;
  align-items: center;
  gap: 9px;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    overflow: hidden;
    color: #172033;
    font-size: 12px;
    font-weight: 650;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    overflow: hidden;
    color: #8b93a5;
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.staff-avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: #eef4ff;
  color: #2f5bff;
  font-size: 11px;
  font-weight: 750;
}

.role-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;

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

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 650;
  text-transform: capitalize;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.status-active {
  background: #ecfdf3;
  color: #027a48;
}

.status-inactive {
  background: #fef2f2;
  color: #b91c1c;
}

.status-suspended {
  background: #fff7ed;
  color: #c2410c;
}

.last-login-cell {
  color: #667085 !important;
  font-size: 11px !important;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
}

.text-action {
  padding: 0;
  border: 0;
  background: none;
  color: #2f5bff;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;

  &:hover:not(:disabled) {
    text-decoration: underline;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.deactivate-action {
  color: #b42318;
}

.activate-action {
  color: #027a48;
}

.staff-modal-overlay {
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

.staff-modal {
  width: 100%;
  max-width: 520px;
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  padding: 22px;
  border: 1px solid #e5e7eb;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(0 0 0 / 22%);
}

.modal-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 18px;

  h3 {
    margin: 4px 0 0;
    color: #172033;
    font-size: 19px;
    font-weight: 750;
  }
}

.modal-eyebrow {
  color: #2f5bff;
  font-size: 10px;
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
  font-size: 20px;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.staff-form {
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

  > span {
    color: #475467;
    font-size: 11px;
    font-weight: 650;
  }

  input,
  select {
    box-sizing: border-box;
    width: 100%;
    height: 38px;
    padding: 0 10px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;

    &:focus {
      border-color: #a4b9f4;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(47 91 255 / 10%);
    }

    &:disabled {
      opacity: 0.65;
    }
  }

  small {
    color: #98a2b3;
    font-size: 10px;
    line-height: 1.5;
  }
}

.form-full {
  grid-column: 1 / -1;
}

.role-permission-note {
  color: #2f5bff !important;
  font-weight: 600;
}

.form-error {
  margin: 0;
  padding: 10px 11px;
  border: 1px solid #fecdca;
  border-radius: 8px;
  background: #fef3f2;
  color: #b42318;
  font-size: 11px;
  line-height: 1.5;
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.confirm-modal {
  max-width: 420px;
  text-align: center;

  h3 {
    margin: 10px 0 8px;
    color: #172033;
    font-size: 18px;
  }

  p {
    margin: 0 0 17px;
    color: #667085;
    font-size: 12px;
    line-height: 1.65;
  }

  .form-actions {
    justify-content: center;
  }
}

.confirm-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: #fef3f2;
  color: #b42318;
  font-size: 22px;
}

@media (max-width: 640px) {
  .staff-toolbar {
    flex-direction: column;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .form-full {
    grid-column: auto;
  }
}
</style>
