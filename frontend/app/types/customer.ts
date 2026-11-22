export type CustomerType = 'individual' | 'business'
export type CustomerStatus = 'all' | 'active' | 'inactive'
export type CustomerSortBy = 'createdAt' | 'customerCode' | 'name' | 'companyName'
export type SortOrder = 'asc' | 'desc'

export interface Customer {
  id: string
  businessId: string
  customerCode: string
  customerType: CustomerType
  name: string | null
  companyName: string | null
  contactPerson: string | null
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

interface CustomerContactInput {
  contactPerson?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  notes?: string | null
}

export type CreateCustomerInput =
  | (CustomerContactInput & {
      customerType: 'individual'
      name: string
    })
  | (CustomerContactInput & {
      customerType: 'business'
      companyName: string
    })

export interface UpdateCustomerInput extends CustomerContactInput {
  name?: string
  companyName?: string
}

export interface CustomerFilters {
  search?: string
  customerType?: CustomerType
  status?: CustomerStatus
  page: number
  limit: number
  sortBy: CustomerSortBy
  sortOrder: SortOrder
}

export interface CustomerPagination {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface CustomerListResult {
  items: Customer[]
  pagination: CustomerPagination
}
