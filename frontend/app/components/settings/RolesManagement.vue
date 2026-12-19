<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ConfirmationDialog from '@components/common/ConfirmationDialog.vue'
import type {
  BusinessRole,
  CreateRoleInput,
  PermissionModule,
  RoleListFilters,
  UpdateRoleInput,
} from '../../types/role'

const { $roleService } = useNuxtApp()
const { business } = useBusiness()

const businessId = computed(() => business.value?.id ?? '')

const roles = ref<BusinessRole[]>([])
const permissionModules = ref<PermissionModule[]>([])

const loading = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const successMessage = ref<string | null>(null)

const searchQuery = ref('')
const statusFilter = ref<'all' | 'active' | 'inactive'>('active')

const showForm = ref(false)
const editingRoleId = ref<string | null>(null)

const showDeactivateDialog = ref(false)
const showReactivateDialog = ref(false)
const selectedRole = ref<BusinessRole | null>(null)
const deactivating = ref(false)
const reactivating = ref(false)
const showConfirmationDialog = ref(false)

const name = ref('')
const description = ref('')
const selectedPermissions = ref<string[]>([])

const isEditing = computed(() => editingRoleId.value !== null)


const selectedPermissionCount = computed(
  () => selectedPermissions.value.length,
)

const allVisiblePermissionsSelected = computed(
  () => permissionModules.value.length > 0 &&
    permissionModules.value.every(module =>
      module.permissions.every(permission =>
        selectedPermissions.value.includes(permission.key),
      ),
    ),
)

let searchTimeout: ReturnType<typeof setTimeout> | undefined

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback
}

async function loadRoles(): Promise<void> {
  if (!businessId.value) {
    roles.value = []
    error.value = 'Business information is unavailable.'
    return
  }

  loading.value = true
  error.value = null

  try {
    const filters: RoleListFilters = {
      status: statusFilter.value,
      search: searchQuery.value.trim(),
    }

    roles.value = await $roleService.getRoles(businessId.value, filters)
  } catch (err) {
    error.value = getErrorMessage(err, 'Failed to load roles.')
  } finally {
    loading.value = false
  }
}

async function loadPermissionCatalog(): Promise<void> {
  try {
    permissionModules.value = await $roleService.getPermissionCatalog()
  } catch (err) {
    error.value = getErrorMessage(
      err,
      'Failed to load permission catalog.',
    )
  }
}

async function initialize(): Promise<void> {
  await Promise.all([
    loadPermissionCatalog(),
    loadRoles(),
  ])
}

function resetForm(): void {
  name.value = ''
  description.value = ''
  selectedPermissions.value = []
  editingRoleId.value = null
}

function openCreateForm(): void {
  resetForm()
  error.value = null
  successMessage.value = null
  showForm.value = true
}

function openEditForm(role: BusinessRole): void {
  resetForm()
  error.value = null
  successMessage.value = null

  editingRoleId.value = role.id
  name.value = role.name
  description.value = role.description
  selectedPermissions.value = [...role.permissions]

  showForm.value = true
}

function closeForm(): void {
  if (saving.value) return

  showForm.value = false
  resetForm()
}

function isPermissionSelected(key: string): boolean {
  return selectedPermissions.value.includes(key)
}

function togglePermission(key: string): void {
  if (isPermissionSelected(key)) {
    selectedPermissions.value = selectedPermissions.value.filter(
      permission => permission !== key,
    )
    return
  }

  selectedPermissions.value = [...selectedPermissions.value, key]
}

function isModuleFullySelected(module: PermissionModule): boolean {
  return module.permissions.every(permission =>
    selectedPermissions.value.includes(permission.key),
  )
}

function toggleModule(module: PermissionModule): void {
  const moduleKeys = module.permissions.map(permission => permission.key)

  if (isModuleFullySelected(module)) {
    selectedPermissions.value = selectedPermissions.value.filter(
      key => !moduleKeys.includes(key),
    )
    return
  }

  selectedPermissions.value = [
    ...new Set([...selectedPermissions.value, ...moduleKeys]),
  ]
}

function toggleAllPermissions(): void {
  if (allVisiblePermissionsSelected.value) {
    selectedPermissions.value = []
    return
  }

  selectedPermissions.value = permissionModules.value.flatMap(module =>
    module.permissions.map(permission => permission.key),
  )
}

async function saveRole(): Promise<void> {
  error.value = null
  successMessage.value = null

  const normalizedName = name.value.trim()

  if (normalizedName.length < 2 || normalizedName.length > 60) {
    error.value = 'Role name must contain between 2 and 60 characters.'
    return
  }

  if (description.value.trim().length > 250) {
    error.value = 'Description cannot exceed 250 characters.'
    return
  }

  if (!businessId.value) {
    error.value = 'Business information is unavailable.'
    return
  }

  saving.value = true

  try {
    if (isEditing.value && editingRoleId.value) {
      const input: UpdateRoleInput = {
        name: normalizedName,
        description: description.value.trim(),
        permissions: selectedPermissions.value,
      }

      await $roleService.updateRole(
        editingRoleId.value,
        businessId.value,
        input,
      )

      successMessage.value = 'Role updated successfully.'
    } else {
      const input: CreateRoleInput = {
        name: normalizedName,
        description: description.value.trim(),
        permissions: selectedPermissions.value,
      }

      await $roleService.createRole(input)

      successMessage.value = 'Role created successfully.'
    }

    showForm.value = false
    resetForm()
    await loadRoles()
  } catch (err) {
    error.value = getErrorMessage(err, 'Failed to save role.')
  } finally {
    saving.value = false
  }
}

function openDeactivateDialog(role: BusinessRole): void {
  selectedRole.value = role
  showDeactivateDialog.value = true
}

function closeDeactivateDialog(): void {
  if (deactivating.value) return

  showDeactivateDialog.value = false
  selectedRole.value = null
}

async function deactivateRole(): Promise<void> {
  if (!selectedRole.value || !businessId.value) return

  deactivating.value = true
  error.value = null
  successMessage.value = null

  try {
    await $roleService.deactivateRole(
      selectedRole.value.id,
      businessId.value,
    )

    successMessage.value = 'Role deactivated successfully.'
    showConfirmationDialog.value = false
    showDeactivateDialog.value = false
    selectedRole.value = null
    await loadRoles()
  } catch (err) {
    error.value = getErrorMessage(err, 'Failed to deactivate role.')
  } finally {
    deactivating.value = false
  }
}

function openReactivateDialog(role: BusinessRole): void {
  selectedRole.value = role
  showReactivateDialog.value = true
}

function closeReactivateDialog(): void {
  if (reactivating.value) return

  showReactivateDialog.value = false
  selectedRole.value = null
}

async function reactivateRole(): Promise<void> {
  if (!selectedRole.value || !businessId.value) return

  reactivating.value = true
  error.value = null
  successMessage.value = null

  try {
    await $roleService.updateRole(
      selectedRole.value.id,
      businessId.value,
      { isActive: true },
    )

    successMessage.value = 'Role reactivated successfully.'
    showReactivateDialog.value = false
    selectedRole.value = null
    await loadRoles()
  } catch (err) {
    error.value = getErrorMessage(err, 'Failed to reactivate role.')
  } finally {
    reactivating.value = false
  }
}

watch(statusFilter, () => {
  void loadRoles()
})

watch(searchQuery, () => {
  if (searchTimeout) clearTimeout(searchTimeout)

  searchTimeout = setTimeout(() => {
    void loadRoles()
  }, 300)
})

onMounted(() => {
  void initialize()
})

onBeforeUnmount(() => {
  if (searchTimeout) clearTimeout(searchTimeout)
})
</script>

<template>
  <div class="roles-management">
    <div class="toolbar">
      <div class="toolbar-spacer"></div>

      <button
        type="button"
        class="button button-primary"
        @click="openCreateForm"
      >
        <span aria-hidden="true">+</span>
        Create Role
      </button>
    </div>

    <div class="filters">
      <div class="filter-field search-field">
        <label for="role-search">Search by role name</label>
        <div class="search-input-wrapper">
          <Icon name="lucide:search" class="search-icon" />
          <input
            id="role-search"
            v-model="searchQuery"
            type="search"
            placeholder="Search by role name..."
            aria-label="Search by role name"
          />
        </div>
      </div>

      <div class="filter-field status-field">
        <label for="role-status-filter">Filter by status</label>
        <select
          id="role-status-filter"
          v-model="statusFilter"
          aria-label="Filter roles by status"
        >
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="all">All Roles</option>
        </select>
      </div>
    </div>


    <div v-if="error && !showForm" class="alert alert-error" role="alert">
      {{ error }}
    </div>

    <div v-if="successMessage" class="alert alert-success" role="status">
      {{ successMessage }}
    </div>

    <div v-if="loading" class="state-message">
      Loading roles...
    </div>

    <div v-else-if="roles.length === 0" class="empty-state">
      <h3>No roles found</h3>
      <p>
        Create a role to define which permissions are available
        to a business role.
      </p>
      <button
        type="button"
        class="button button-primary"
        @click="openCreateForm"
      >
        Create your first role
      </button>
    </div>

    <div v-else class="table-wrapper">
      <table class="roles-table">
        <thead>
          <tr>
            <th>Role Name</th>
            <th>Permissions</th>
            <th>Status</th>
            <th class="actions-heading">Actions</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="role in roles" :key="role.id">
            <td>
              <div class="role-name">{{ role.name }}</div>
              <div class="role-description">
                {{ role.description || 'No description' }}
              </div>
            </td>

            <td>
              <span class="permission-count">
                {{ role.permissions.length }} permissions
              </span>
            </td>

            <td>
              <span
                class="status"
                :class="role.isActive ? 'status-active' : 'status-inactive'"
              >
                {{ role.isActive ? 'Active' : 'Inactive' }}
              </span>
            </td>

            <td class="actions">
              <template v-if="role.isActive">
                <button
                  type="button"
                  class="icon-button"
                  :aria-label="`Edit ${role.name}`"
                  title="Edit role"
                  @click="openEditForm(role)"
                >
                  <Icon name="lucide:pencil" />
                </button>

                <button
                  type="button"
                  class="icon-button"
                  :aria-label="`Deactivate ${role.name}`"
                  title="Deactivate role"
                  @click="openDeactivateDialog(role)"
                >
                  <Icon name="lucide:archive" />
                </button>
              </template>

              <button
                v-else
                type="button"
                class="icon-button"
                :aria-label="`Reactivate ${role.name}`"
                title="Reactivate role"
                :disabled="reactivating"
                @click="openReactivateDialog(role)"
              >
                <Icon name="lucide:rotate-cw" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <Teleport to="body">
      <div
        v-if="showForm"
        class="modal-backdrop"
        @click.self="closeForm"
      >
        <section
          class="modal modal-large"
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-form-title"
        >
          <header class="modal-header">
            <div>
              <h2 id="role-form-title">
                {{ isEditing ? 'Edit Role' : 'Create Role' }}
              </h2>
              <p>
                Configure the role details and select its permissions.
              </p>
            </div>

            <button
              type="button"
              class="close-button"
              aria-label="Close"
              :disabled="saving"
              @click="closeForm"
            >
              ×
            </button>
          </header>

          <form class="role-form" @submit.prevent="saveRole">
            <div v-if="error" class="alert alert-error" role="alert">
              {{ error }}
            </div>

            <div class="form-field">
              <label for="role-name">Role name *</label>
              <input
                id="role-name"
                v-model="name"
                type="text"
                maxlength="60"
                minlength="2"
                placeholder="e.g. Manager"
                required
              />
              <small>2–60 characters. Role names must be unique in your business.</small>
            </div>

            <div class="form-field">
              <label for="role-description">Description</label>
              <textarea
                id="role-description"
                v-model="description"
                maxlength="250"
                rows="2"
                placeholder="Describe the responsibilities of this role."
              />
              <small>{{ description.length }}/250 characters</small>
            </div>

            <div class="permissions-heading">
              <div>
                <h3>Permissions</h3>
                <p>
                  {{ selectedPermissionCount }} permissions selected
                </p>
              </div>

              <button
                type="button"
                class="text-button"
                @click="toggleAllPermissions"
              >
                {{
                  allVisiblePermissionsSelected
                    ? 'Clear all'
                    : 'Select all'
                }}
              </button>
            </div>

            <div v-if="permissionModules.length === 0" class="state-message">
              Loading permission catalog...
            </div>

            <div v-else class="permission-modules">
              <section
                v-for="module in permissionModules"
                :key="module.module"
                class="permission-module"
              >
                <div class="module-header">
                  <label class="module-select">
                    <input
                      type="checkbox"
                      :checked="isModuleFullySelected(module)"
                      @change="toggleModule(module)"
                    />
                    <strong>{{ module.label }}</strong>
                  </label>

                  <span>
                    {{
                      module.permissions.filter(permission =>
                        selectedPermissions.includes(permission.key),
                      ).length
                    }}/{{ module.permissions.length }}
                  </span>
                </div>

                <label
                  v-for="permission in module.permissions"
                  :key="permission.key"
                  class="permission-item"
                >
                  <input
                    type="checkbox"
                    :checked="isPermissionSelected(permission.key)"
                    @change="togglePermission(permission.key)"
                  />

                  <span class="permission-copy">
                    <strong>{{ permission.label }}</strong>
                    <small>{{ permission.description }}</small>
                  </span>
                </label>
              </section>
            </div>

            <footer class="modal-footer">
              <button
                type="button"
                class="button button-secondary"
                :disabled="saving"
                @click="closeForm"
              >
                Cancel
              </button>

              <button
                type="submit"
                class="button button-primary"
                :disabled="saving || permissionModules.length === 0"
              >
                {{ saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Role' }}
              </button>
            </footer>
          </form>
        </section>
      </div>

    </Teleport>

    <ConfirmationDialog
      v-model="showDeactivateDialog"
      title="Deactivate Role"
      :message="`Are you sure you want to deactivate ${selectedRole?.name ?? 'this role'}? This action will mark the role as inactive. It will not permanently delete its data.`"
      confirm-text="Deactivate"
      cancel-text="Cancel"
      variant="danger"
      :loading="deactivating"
      @confirm="deactivateRole"
      @cancel="closeDeactivateDialog"
    />

    <ConfirmationDialog
      v-model="showReactivateDialog"
      title="Reactivate Role"
      :message="`Are you sure you want to reactivate ${selectedRole?.name ?? 'this role'}? The role will become active again.`"
      confirm-text="Reactivate"
      cancel-text="Cancel"
      :loading="reactivating"
      @confirm="reactivateRole"
      @cancel="closeReactivateDialog"
    />
  </div>
</template>

<style scoped lang="scss">
.roles-management {
  display: flex;
  flex-direction: column;
  gap: 20px;
  color: #26334d;
}

.toolbar,
.filters,
.actions,
.modal-footer,
.permissions-heading,
.module-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar {
  justify-content: flex-end;
}

.toolbar-spacer {
  flex: 1;
}

.filters {
  align-items: flex-end;
  gap: 16px;
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.filter-field label {
  color: #344054;
  font-size: 12px;
  font-weight: 500;
}

.search-field {
  width: min(100%, 380px);
}

.status-field {
  width: 180px;
  margin-left: auto;
}

.search-input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 12px;
  color: #667085;
  pointer-events: none;
}

.filters .search-input-wrapper input {
  padding-left: 36px;
}

.role-description,
.permission-copy small,
.form-field small,
.permissions-heading p,
.modal-header p,
.muted {
  color: #718096;
  font-size: 13px;
}

.filters input,
.filters select,
.form-field input,
.form-field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #dce3ed;
  border-radius: 8px;
  background: #fff;
  color: #26334d;
  font: inherit;
  outline: none;
}

.filters select {
  width: 100%;
}

.filters input:focus,
.filters select:focus,
.form-field input:focus,
.form-field textarea:focus {
  border-color: #5b7fff;
  box-shadow: 0 0 0 3px rgb(91 127 255 / 12%);
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 38px;
  padding: 8px 14px;
  border: 1px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.button-primary {
  background: #2f5bff;
  color: #fff;
}

.button-primary:hover:not(:disabled) {
  background: #1c43d6;
}

.button-secondary {
  border-color: #dce3ed;
  background: #fff;
  color: #344054;
}

.button-secondary:hover:not(:disabled) {
  background: #f8fafc;
}

.button-danger {
  border-color: #fecaca;
  background: #fff;
  color: #dc2626;
}

.button-danger:hover:not(:disabled) {
  background: #fef2f2;
}

.button-small {
  min-height: 32px;
  padding: 6px 10px;
}

.table-wrapper {
  overflow-x: auto;
  border: 1px solid #e5eaf2;
  border-radius: 10px;
}

.roles-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.roles-table th,
.roles-table td {
  padding: 14px 16px;
  border-bottom: 1px solid #edf0f5;
  vertical-align: middle;
}

.roles-table th {
  background: #f8fafc;
  color: #667085;
  font-size: 12px;
  font-weight: 600;
}

.roles-table tbody tr:last-child td {
  border-bottom: 0;
}

.role-name {
  font-size: 14px;
  font-weight: 600;
}

.role-description {
  margin-top: 4px;
}

.permission-count {
  color: #475467;
  font-size: 13px;
}

.status {
  display: inline-flex;
  padding: 4px 9px;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 600;
}

.status-active {
  background: #ecfdf3;
  color: #027a48;
}

.status-inactive {
  background: #f2f4f7;
  color: #667085;
}

.actions-heading {
  text-align: right;
}

.actions {
  justify-content: flex-end;
}


.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid #dce3ed;
  border-radius: 10px;
  background: #fff;
  color: #667085;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.icon-button:hover {
  border-color: #98a2b3;
  background: #f8fafc;
}

.icon-button :deep(svg) {
  width: 18px;
  height: 18px;
}

.icon-button[aria-label^="Deactivate"] {
  color: #667085;
}

.actions {
  justify-content: flex-end;
  gap: 10px;
}

.roles-table th,
.roles-table td {
  padding: 12px 14px;
}

.roles-table th {
  background: #f8fafc;
  font-size: 12px;
}

.actions-heading {
  text-align: right;
}

.state-message,
.empty-state {
  padding: 36px 20px;
  color: #718096;
  text-align: center;
}

.empty-state {
  border: 1px dashed #dce3ed;
  border-radius: 10px;
}

.empty-state h3 {
  margin: 0 0 8px;
  color: #26334d;
}

.empty-state p {
  margin: 0 0 18px;
  font-size: 14px;
}

.alert {
  padding: 12px 14px;
  border-radius: 8px;
  font-size: 13px;
}

.alert-error {
  border: 1px solid #fecaca;
  background: #fef2f2;
  color: #b91c1c;
}

.alert-success {
  border: 1px solid #a7f3d0;
  background: #ecfdf5;
  color: #047857;
}

.modal-backdrop {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
  padding: 24px;
  background: rgb(15 23 42 / 50%);
}

.modal {
  width: 100%;
  max-height: min(90vh, 900px);
  overflow-y: auto;
  padding: 24px;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 20px 60px rgb(15 23 42 / 20%);
}

.modal-large {
  max-width: 760px;
}

.modal-confirm {
  max-width: 440px;
}

.modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
}

.modal-header h2,
.modal-confirm h2 {
  margin: 0;
  color: #182951;
  font-size: 20px;
}

.modal-header p {
  margin: 6px 0 0;
}

.close-button {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 6px;
  background: #f2f4f7;
  color: #475467;
  font-size: 22px;
  cursor: pointer;
}

.role-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.form-field label {
  font-size: 13px;
  font-weight: 600;
}

.form-field small {
  font-size: 11px;
}

.form-field textarea {
  resize: vertical;
}

.permissions-heading {
  padding-top: 8px;
}

.permissions-heading h3 {
  margin: 0;
  font-size: 16px;
}

.permissions-heading p {
  margin: 4px 0 0;
}

.text-button {
  padding: 6px;
  border: 0;
  background: transparent;
  color: #2f5bff;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.permission-modules {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.permission-module {
  overflow: hidden;
  border: 1px solid #e5eaf2;
  border-radius: 9px;
}

.module-header {
  padding: 11px 12px;
  background: #f8fafc;
  font-size: 12px;
}

.module-header > span {
  color: #718096;
}

.module-select,
.permission-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  cursor: pointer;
}

.module-select input,
.permission-item input {
  width: 15px;
  height: 15px;
  margin-top: 2px;
  accent-color: #2f5bff;
}

.permission-item {
  padding: 11px 12px;
  border-top: 1px solid #edf0f5;
}

.permission-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.permission-copy strong {
  font-size: 12px;
  font-weight: 600;
}

.permission-copy small {
  line-height: 1.4;
  font-size: 11px;
}

.modal-footer {
  justify-content: flex-end;
  padding-top: 16px;
  border-top: 1px solid #edf0f5;
}

.modal-confirm > p {
  color: #475467;
  font-size: 14px;
  line-height: 1.6;
}

.modal-confirm .muted {
  color: #718096;
}

@media (max-width: 640px) {
  .toolbar,
  .filters {
    align-items: stretch;
    flex-direction: column;
  }

  .toolbar > .button,
  .filters select,
  .search-field {
    width: 100%;
  }

  .permission-modules {
    grid-template-columns: 1fr;
  }

  .modal-backdrop {
    align-items: flex-start;
    padding: 12px;
  }

  .modal {
    padding: 18px;
  }

  .actions {
    flex-wrap: wrap;
  }
}

@media (max-width: 640px) {
  .filters {
    flex-direction: column;
    align-items: stretch;
  }

  .search-field,
  .status-field {
    width: 100%;
  }

  .roles-table th,
  .roles-table td {
    padding: 10px;
  }

  .icon-button {
    width: 38px;
    height: 38px;
  }
}
</style>
