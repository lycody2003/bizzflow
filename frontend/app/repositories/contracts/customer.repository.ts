import type {
  Customer,
  CustomerFilters,
  CustomerListResult,
  CreateCustomerInput,
  UpdateCustomerInput,
} from '@app-types/customer'

export interface CustomerRepository {
  findAll(
    businessId: string,
    filters: CustomerFilters,
  ): Promise<CustomerListResult>

  findById(
    id: string,
    businessId: string,
  ): Promise<Customer | null>

  create(data: CreateCustomerInput): Promise<Customer>

  update(
    id: string,
    businessId: string,
    data: UpdateCustomerInput,
  ): Promise<Customer>

  deactivate(id: string, businessId: string): Promise<void>

  activate(id: string, businessId: string): Promise<void>
}
