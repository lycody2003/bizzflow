import type { StaffRepository } from '~/repositories/contracts/staff.repository'
import type {
  CreateStaffInput,
  StaffListFilters,
  StaffListResult,
  StaffMember,
  UpdateStaffInput,
} from '~/types/staff'

export default function createStaffApiRepository(): StaffRepository {
  const { request } = useApi()

  async function findAll(
    businessId: string,
    filters: StaffListFilters = {},
  ): Promise<StaffListResult> {
    if (!businessId.trim()) {
      throw new Error('Business ID is required.')
    }

    const response = await request<StaffListResult>('/staff', {
      method: 'GET',
      query: {
        search: filters.search ?? '',
        status: filters.status ?? 'all',
        roleId: filters.roleId,
        page: filters.page,
        limit: filters.limit,
      },
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load staff.')
    }

    return response.data
  }

  async function findById(
    id: string,
    businessId: string,
  ): Promise<StaffMember | null> {
    if (!id.trim() || !businessId.trim()) return null

    try {
      const response = await request<StaffMember>(`/staff/${id}`, {
        method: 'GET',
        requiresAuth: true,
      })

      return response.success ? response.data ?? null : null
    } catch {
      return null
    }
  }

  async function create(data: CreateStaffInput): Promise<StaffMember> {
    const response = await request<StaffMember>('/staff', {
      method: 'POST',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to create staff account.')
    }

    return response.data
  }

  async function update(
    id: string,
    businessId: string,
    data: UpdateStaffInput,
  ): Promise<StaffMember> {
    const existing = await findById(id, businessId)

    if (!existing) {
      throw new Error('Staff member not found.')
    }

    const response = await request<StaffMember>(`/staff/${id}`, {
      method: 'PATCH',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to update staff account.')
    }

    return response.data
  }

  async function activate(
    id: string,
    businessId: string,
  ): Promise<StaffMember> {
    const existing = await findById(id, businessId)

    if (!existing) {
      throw new Error('Staff member not found.')
    }

    const response = await request<StaffMember>(`/staff/${id}/activate`, {
      method: 'POST',
      body: {},
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to activate staff account.')
    }

    return response.data
  }

  async function deactivate(
    id: string,
    businessId: string,
  ): Promise<StaffMember> {
    const existing = await findById(id, businessId)

    if (!existing) {
      throw new Error('Staff member not found.')
    }

    const response = await request<StaffMember>(`/staff/${id}`, {
      method: 'DELETE',
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to deactivate staff account.')
    }

    return response.data
  }

  return { findAll, findById, create, update, activate, deactivate }
}
