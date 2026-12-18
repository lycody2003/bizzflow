<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type {
  Customer,
  CustomerStatus,
  CustomerType,
  CustomerSortBy,
  SortOrder,
  CreateCustomerInput,
  UpdateCustomerInput,
} from '@app-types/customer'
import CustomerForm from '@components/customers/CustomerForm.vue'
import CustomerSearch from '@components/customers/CustomerSearch.vue'
import BaseDataTable from '@components/data-table/BaseDataTable.vue'
import BasePagination from '@components/data-table/BasePagination.vue'
import ConfirmationDialog from '@components/common/ConfirmationDialog.vue'
import usePermissions from '@composables/usePermissions'

const { $customerService } = useNuxtApp()
const { business, loadBusiness } = useBusiness()
const { can } = usePermissions()

const businessId = computed(() => business.value?.id ?? '')

const customers = ref<Customer[]>([])
const loading = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const successMessage = ref<string | null>(null)

const search = ref('')
const customerType = ref<CustomerType | ''>('')
const status = ref<CustomerStatus>('active')
const sortBy = ref<CustomerSortBy>('createdAt')
const sortOrder = ref<SortOrder>('desc')
const page = ref(1)
const pageSize = ref(10)
const totalItems = ref(0)

const showForm = ref(false)
const editingCustomer = ref<Customer | null>(null)
const showDeactivateDialog = ref(false)
const showActivateDialog = ref(false)
const selectedCustomer = ref<Customer | null>(null)

let requestId = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined

async function loadCustomers() {
  if (!businessId.value) return

  const currentRequest = ++requestId
  loading.value = true
  error.value = null

  try {
    const result = await $customerService.getCustomers(businessId.value, {
      search: search.value.trim() || undefined,
      customerType: customerType.value || undefined,
      status: status.value,
      page: page.value,
      limit: pageSize.value,
      sortBy: sortBy.value,
      sortOrder: sortOrder.value,
    })

    if (currentRequest !== requestId) return

    customers.value = result.items
    totalItems.value = result.pagination.total
  } catch (err: unknown) {
    if (currentRequest !== requestId) return

    const message = err instanceof Error ? err.message : 'Unable to load customers.'
    error.value = message
    customers.value = []
    totalItems.value = 0
  } finally {
    if (currentRequest === requestId) {
      loading.value = false
    }
  }
}

function openCreateForm() {
  editingCustomer.value = null
  showForm.value = true
}

function openEditForm(customer: Customer) {
  if (!customer.isActive) return
  editingCustomer.value = customer
  showForm.value = true
}

function closeForm() {
  if (saving.value) return
  showForm.value = false
  editingCustomer.value = null
}

async function handleFormSubmit(
  payload: CreateCustomerInput | UpdateCustomerInput,
) {
  if (!businessId.value) return

  saving.value = true
  error.value = null
  successMessage.value = null

  try {
    if (editingCustomer.value) {
      await $customerService.updateCustomer(
        editingCustomer.value.id,
        businessId.value,
        payload as UpdateCustomerInput,
      )
      successMessage.value = 'Customer updated successfully.'
    } else {
      await $customerService.createCustomer(payload as CreateCustomerInput)
      successMessage.value = 'Customer created successfully.'
      page.value = 1
    }

    showForm.value = false
    editingCustomer.value = null
    await loadCustomers()
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : 'Unable to save customer.'
  } finally {
    saving.value = false
  }
}

function openDeactivateDialog(customer: Customer) {
  selectedCustomer.value = customer
  showDeactivateDialog.value = true
}

async function confirmDeactivate() {
  if (!selectedCustomer.value || !businessId.value) return

  saving.value = true
  error.value = null
  successMessage.value = null

  try {
    await $customerService.deactivateCustomer(
      selectedCustomer.value.id,
      businessId.value,
    )

    successMessage.value = 'Customer deactivated successfully.'
    showDeactivateDialog.value = false
    selectedCustomer.value = null

    if (customers.value.length === 1 && page.value > 1) {
      page.value -= 1
    } else {
      await loadCustomers()
    }
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : 'Unable to deactivate customer.'
  } finally {
    saving.value = false
  }
}

function openActivateDialog(customer: Customer) {
  selectedCustomer.value = customer
  showActivateDialog.value = true
}

async function confirmActivate() {
  if (!selectedCustomer.value || !businessId.value) return

  saving.value = true
  error.value = null
  successMessage.value = null

  try {
    await $customerService.activateCustomer(
      selectedCustomer.value.id,
      businessId.value,
    )

    successMessage.value = 'Customer activated successfully.'
    showActivateDialog.value = false
    selectedCustomer.value = null
    await loadCustomers()
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : 'Unable to activate customer.'
  } finally {
    saving.value = false
  }
}

function clearFilters() {
  search.value = ''
  customerType.value = ''
  status.value = 'active'
  sortBy.value = 'createdAt'
  sortOrder.value = 'desc'
  page.value = 1
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(value))
}

watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer)

  searchTimer = setTimeout(() => {
    page.value = 1
    void loadCustomers()
  }, 350)
})

watch(
  [customerType, status, sortBy, sortOrder, page, pageSize],
  () => {
    void loadCustomers()
  },
)

onMounted(async () => {
  await loadBusiness()
  await loadCustomers()
})

onUnmounted(() => {
  requestId += 1
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <div class="customers-view">
    <header class="page-header">
      <div>
        <h1>Customers</h1>
        <p>Manage your individual and business customers.</p>
      </div>

      <button v-if="can('customers.create')" type="button" class="add-button" @click="openCreateForm">
        <Icon name="lucide:plus" />
        Add Customer
      </button>
    </header>

    <div v-if="error" class="alert error-alert">
      <Icon name="lucide:alert-circle" />
      <span>{{ error }}</span>
      <button type="button" aria-label="Dismiss error" @click="error = null">
        <Icon name="lucide:x" />
      </button>
    </div>

    <div v-if="successMessage" class="alert success-alert">
      <Icon name="lucide:check-circle" />
      <span>{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss message" @click="successMessage = null">
        <Icon name="lucide:x" />
      </button>
    </div>

    <section class="customer-content">
      <CustomerSearch
        v-model:search="search"
        v-model:customer-type="customerType"
        v-model:status="status"
        v-model:sort-by="sortBy"
        v-model:sort-order="sortOrder"
        @clear="clearFilters"
      />

      <BaseDataTable
        min-width="1050px"
        :loading="loading"
        :empty="!loading && customers.length === 0"
        empty-title="No customers found"
        empty-message="Try changing your search or filters, or add a new customer."
      >
        <thead>
          <tr>
            <th>Customer</th>
            <th>Customer Code</th>
            <th>Type</th>
            <th>Contact</th>
            <th>Email / Phone</th>
            <th>Status</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>

        <tbody>
          <tr v-for="customer in customers" :key="customer.id">
            <td>
              <div class="customer-name">
                <strong>
                  {{ customer.customerType === 'individual' ? customer.name : customer.companyName }}
                </strong>
                <span v-if="customer.customerType === 'business' && customer.contactPerson">
                  {{ customer.contactPerson }}
                </span>
              </div>
            </td>
            <td><span class="customer-code">{{ customer.customerCode }}</span></td>
            <td>
              <span class="type-label">
                {{ customer.customerType === 'individual' ? 'Individual' : 'Business' }}
              </span>
            </td>
            <td>{{ customer.contactPerson || '—' }}</td>
            <td>
              <div class="contact-info">
                <span>{{ customer.email || '—' }}</span>
                <span>{{ customer.phone || '—' }}</span>
              </div>
            </td>
            <td>
              <span :class="['status-badge', customer.isActive ? 'active' : 'inactive']">
                {{ customer.isActive ? 'Active' : 'Inactive' }}
              </span>
            </td>
            <td>{{ formatDate(customer.createdAt) }}</td>
            <td>
              <div class="row-actions">
                <button
                  v-if="can('customers.update')"
                  type="button"
                  title="Edit customer"
                  aria-label="Edit customer"
                  :disabled="!customer.isActive"
                  @click="openEditForm(customer)"
                >
                  <Icon name="lucide:pencil" />
                </button>
                <button
                  v-if="customer.isActive && can('customers.deactivate')"
                  type="button"
                  class="deactivate-action"
                  title="Deactivate customer"
                  aria-label="Deactivate customer"
                  @click="openDeactivateDialog(customer)"
                >
                  <Icon name="lucide:user-round-x" />
                </button>
                <button
                  v-if="!customer.isActive && can('customers.update')"
                  type="button"
                  class="activate-action"
                  title="Activate customer"
                  aria-label="Activate customer"
                  @click="openActivateDialog(customer)"
                >
                  <Icon name="lucide:user-round-check" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </BaseDataTable>

      <BasePagination
        v-model:page="page"
        v-model:page-size="pageSize"
        :total-items="totalItems"
      />
    </section>

    <CustomerForm
      v-if="showForm"
      :submitting="saving"
      :initial-customer="editingCustomer"
      @submit="handleFormSubmit"
      @cancel="closeForm"
    />

    <ConfirmationDialog
      v-model="showDeactivateDialog"
      title="Deactivate Customer"
      message="Are you sure you want to deactivate this customer?"
      confirm-text="Deactivate"
      cancel-text="Cancel"
      variant="danger"
      :loading="saving"
      :item-name="selectedCustomer?.customerType === 'individual'
        ? selectedCustomer?.name ?? ''
        : selectedCustomer?.companyName ?? ''"
      @confirm="confirmDeactivate"
    />

    <ConfirmationDialog
      v-model="showActivateDialog"
      title="Activate Customer"
      message="Are you sure you want to activate this customer?"
      confirm-text="Activate"
      cancel-text="Cancel"
      :loading="saving"
      :item-name="selectedCustomer?.customerType === 'individual'
        ? selectedCustomer?.name ?? ''
        : selectedCustomer?.companyName ?? ''"
      @confirm="confirmActivate"
    />
  </div>
</template>

<style scoped lang="scss">
.customers-view {
  width: 100%;
  min-width: 0;
  padding: 24px;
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
    font-size: 23px;
    font-weight: 650;
  }

  p {
    margin: 6px 0 0;
    color: #737373;
    font-size: 13px;
  }
}

.add-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 15px;
  border: 1px solid #2563eb;
  border-radius: 7px;
  background: #2563eb;
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.customer-content {
  padding: 20px;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
}

.customer-name,
.contact-info {
  display: grid;
  gap: 5px;

  strong {
    color: #1f2937;
    font-size: 13px;
    font-weight: 600;
  }

  span {
    color: #64748b;
    font-size: 11px;
  }
}

.customer-code {
  color: #2563eb;
  font-size: 12px;
  font-weight: 600;
}

.type-label {
  color: #475569;
  font-size: 12px;
}

.status-badge {
  display: inline-flex;
  padding: 5px 9px;
  border-radius: 20px;
  font-size: 11px;
  font-weight: 600;

  &.active {
    background: #ecfdf5;
    color: #047857;
  }

  &.inactive {
    background: #f1f5f9;
    color: #64748b;
  }
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 7px;

  button {
    display: grid;
    place-items: center;
    width: 31px;
    height: 31px;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
    background: #fff;
    color: #64748b;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .deactivate-action {
    color: #dc2626;
  }
}

.alert {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 15px;
  padding: 11px 13px;
  border: 1px solid;
  border-radius: 7px;
  font-size: 12px;

  span {
    flex: 1;
  }

  button {
    display: grid;
    place-items: center;
    border: 0;
    background: transparent;
    cursor: pointer;
  }
}

.error-alert {
  border-color: #fecaca;
  background: #fef2f2;
  color: #b91c1c;
}

.success-alert {
  border-color: #a7f3d0;
  background: #ecfdf5;
  color: #047857;
}

@media (max-width: 650px) {
  .customers-view {
    padding: 16px;
  }

  .page-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .customer-content {
    padding: 12px;
  }
}
</style>
