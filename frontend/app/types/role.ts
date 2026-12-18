export interface BusinessRole {
  id: string
  businessId: string
  name: string
  description: string
  permissions: string[]
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface PermissionDefinition {
  key: string
  label: string
  description: string
}

export interface PermissionModule {
  module: string
  label: string
  permissions: PermissionDefinition[]
}

export interface CreateRoleInput {
  name: string
  description: string
  permissions: string[]
}

export interface UpdateRoleInput {
  name?: string
  description?: string
  permissions?: string[]
  isActive?: boolean
}

export interface RoleListFilters {
  status?: 'all' | 'active' | 'inactive'
  search?: string
}
