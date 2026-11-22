import type { ApiResponse } from '@app-types/auth'
import type {
  Customer,
  CustomerFilters,
  CustomerListResult,
  CreateCustomerInput,
  UpdateCustomerInput,
} from '@app-types/customer'
import type {
  CustomerRepository,
} from '@repositories/contracts/customer.repository'

interface BackendCustomer {
  _id: string
  businessId: string
  customerCode: string
  customerType: 'individual' | 'business'
  name?: string | null
  companyName?: string | null
  contactPerson?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  notes?: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

interface BackendCustomerListResponse {
  items: BackendCustomer[]
  pagination: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

function mapCustomer(data: BackendCustomer): Customer {
  return {
    id: data._id,
    businessId: String(data.businessId),
    customerCode: data.customerCode,
    customerType: data.customerType,
    name: data.name ?? null,
    companyName: data.companyName ?? null,
    contactPerson: data.contactPerson ?? null,
    phone: data.phone ?? null,
    email: data.email ?? null,
    address: data.address ?? null,
    notes: data.notes ?? null,
    isActive: data.isActive,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

export default function createCustomerApiRepository(): CustomerRepository {
  const { request } = useApi()

  async function findAll(
    businessId: string,
    filters: CustomerFilters,
  ): Promise<CustomerListResult> {
    if (!businessId.trim()) {
      throw new Error('Business ID is required.')
    }

    const response = await request<BackendCustomerListResponse>(
      '/customers',
      {
        method: 'GET',
        query: {
          search: filters.search,
          customerType: filters.customerType,
          status: filters.status,
          page: filters.page,
          limit: filters.limit,
          sortBy: filters.sortBy,
          sortOrder: filters.sortOrder,
        },
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load customers.')
    }

    const items = response.data.items.map(mapCustomer)

    if (items.some(customer => customer.businessId !== businessId)) {
      throw new Error('Customer data does not belong to the selected business.')
    }

    return {
      items,
      pagination: response.data.pagination,
    }
  }

  async function findById(
    id: string,
    businessId: string,
  ): Promise<Customer | null> {
    const response = await request<BackendCustomer>(`/customers/${id}`, {
      method: 'GET',
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      if (response.message === 'Customer not found.') return null
      throw new Error(response.message || 'Unable to load customer.')
    }

    const customer = mapCustomer(response.data)

    return customer.businessId === businessId ? customer : null
  }

  async function create(data: CreateCustomerInput): Promise<Customer> {
    const response = await request<BackendCustomer>('/customers', {
      method: 'POST',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to create customer.')
    }

    return mapCustomer(response.data)
  }

  async function update(
    id: string,
    businessId: string,
    data: UpdateCustomerInput,
  ): Promise<Customer> {
    const response = await request<BackendCustomer>(`/customers/${id}`, {
      method: 'PATCH',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to update customer.')
    }

    const customer = mapCustomer(response.data)

    if (customer.businessId !== businessId) {
      throw new Error('Customer does not belong to the selected business.')
    }

    return customer
  }

  async function deactivate(
    id: string,
    businessId: string,
  ): Promise<void> {
    const customer = await findById(id, businessId)

    if (!customer) {
      throw new Error('Customer not found.')
    }

    const response = await request<BackendCustomer>(`/customers/${id}`, {
      method: 'DELETE',
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success) {
      throw new Error(response.message || 'Unable to deactivate customer.')
    }
  }

  async function activate(
    id: string,
    businessId: string,
  ): Promise<void> {
    const response = await request<BackendCustomer>(
      `/customers/${id}/activate`,
      {
        method: 'PATCH',
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to activate customer.')
    }

    const customer = mapCustomer(response.data)

    if (customer.businessId !== businessId) {
      throw new Error('Customer does not belong to the selected business.')
    }
  }

  return {
    findAll,
    findById,
    create,
    update,
    deactivate,
    activate,
  }
}
