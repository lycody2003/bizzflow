export type StaffStatus = 'active' | 'inactive' | 'suspended'

export interface StaffRoleSummary {
  id: string
  name: string
  description: string
  permissions: string[]
  isActive: boolean
}

export interface StaffMember {
  id: string
  firstName: string
  lastName: string
  email: string
  status: StaffStatus
  roleId: string
  role: StaffRoleSummary | null
  lastLoginAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateStaffInput {
  firstName: string
  lastName: string
  email: string
  password: string
  roleId: string
}

export interface UpdateStaffInput {
  firstName?: string
  lastName?: string
  email?: string
  password?: string
  roleId?: string
  status?: 'active' | 'inactive'
}

export interface StaffListFilters {
  search?: string
  status?: 'all' | 'active' | 'inactive'
  roleId?: string
  page?: number
  limit?: number
}

export interface StaffPagination {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface StaffListResult {
  items: StaffMember[]
  pagination: StaffPagination
}
