import type {
  BusinessRole,
  CreateRoleInput,
  UpdateRoleInput,
  RoleListFilters,
  PermissionModule,
} from '@app-types/role'

import type {
  RoleRepository,
} from '@repositories/contracts/role.repository'

interface BackendRole {
  _id: string
  businessId: string
  name: string
  description: string
  permissions: string[]
  isActive: boolean
  createdAt: string
  updatedAt: string
}

function mapRole(data: BackendRole): BusinessRole {
  return {
    id: data._id,
    businessId: String(data.businessId),
    name: data.name,
    description: data.description,
    permissions: data.permissions,
    isActive: data.isActive,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

export default function createRoleApiRepository(): RoleRepository {
  const { request } = useApi()

  async function findAll(
    businessId: string,
    filters: RoleListFilters = {},
  ): Promise<BusinessRole[]> {
    if (!businessId.trim()) {
      throw new Error('Business ID is required.')
    }

    const response = await request<BackendRole[]>('/roles', {
      method: 'GET',
      query: {
        status: filters.status ?? 'active',
        search: filters.search ?? '',
      },
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load roles.')
    }

    const roles = response.data.map(mapRole)

    if (roles.some(role => role.businessId !== businessId)) {
      throw new Error('A role does not belong to the selected business.')
    }

    return roles
  }

  async function findById(
    id: string,
    businessId: string,
  ): Promise<BusinessRole | null> {
    const roles = await findAll(businessId, { status: 'all' })
    return roles.find(role => role.id === id) ?? null
  }

  async function create(data: CreateRoleInput): Promise<BusinessRole> {
    const response = await request<BackendRole>('/roles', {
      method: 'POST',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to create role.')
    }

    return mapRole(response.data)
  }

  async function update(
    id: string,
    businessId: string,
    data: UpdateRoleInput,
  ): Promise<BusinessRole> {
    const response = await request<BackendRole>(`/roles/${id}`, {
      method: 'PATCH',
      body: data,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to update role.')
    }

    const role = mapRole(response.data)

    if (role.businessId !== businessId) {
      throw new Error('Role does not belong to the selected business.')
    }

    return role
  }

  async function deactivate(
    id: string,
    businessId: string,
  ): Promise<void> {
    const existingRole = await findById(id, businessId)

    if (!existingRole) {
      throw new Error('Role not found.')
    }

    const response = await request<BackendRole>(`/roles/${id}`, {
      method: 'DELETE',
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success) {
      throw new Error(response.message || 'Unable to deactivate role.')
    }
  }

  async function getPermissionCatalog(): Promise<PermissionModule[]> {
    const response = await request<PermissionModule[]>('/permissions', {
      method: 'GET',
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to load permission catalog.',
      )
    }

    return response.data
  }

  return {
    findAll,
    findById,
    create,
    update,
    deactivate,
    getPermissionCatalog,
  }
}
