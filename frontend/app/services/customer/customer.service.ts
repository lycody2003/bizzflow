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

export class CustomerService {
  constructor(
    private readonly repository: CustomerRepository,
  ) {}

  async getCustomers(
    businessId: string,
    filters: CustomerFilters,
  ): Promise<CustomerListResult> {
    this.validateBusinessId(businessId)
    this.validateFilters(filters)

    return this.repository.findAll(businessId, filters)
  }

  async getCustomer(
    id: string,
    businessId: string,
  ): Promise<Customer | null> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    return this.repository.findById(id, businessId)
  }

  async createCustomer(data: CreateCustomerInput): Promise<Customer> {
    this.validateCustomerName(data)

    return this.repository.create(this.normalizeCreateInput(data))
  }

  async updateCustomer(
    id: string,
    businessId: string,
    data: UpdateCustomerInput,
  ): Promise<Customer> {
    this.validateBusinessId(businessId)
    this.validateId(id)
    this.validateUpdateInput(data)

    return this.repository.update(
      id,
      businessId,
      this.normalizeUpdateInput(data),
    )
  }

  async deactivateCustomer(
    id: string,
    businessId: string,
  ): Promise<void> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    await this.repository.deactivate(id, businessId)
  }

  async activateCustomer(
    id: string,
    businessId: string,
  ): Promise<void> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    await this.repository.activate(id, businessId)
  }

  private validateBusinessId(businessId: string): void {
    if (!businessId?.trim()) {
      throw new Error('Business ID is required.')
    }
  }

  private validateId(id: string): void {
    if (!id?.trim()) {
      throw new Error('Customer ID is required.')
    }
  }

  private validateCustomerName(
    data: CreateCustomerInput | UpdateCustomerInput,
  ): void {
    if ('customerType' in data) {
      const name = data.customerType === 'individual'
        ? data.name
        : data.companyName

      if (!name?.trim() || name.trim().length < 2 || name.trim().length > 150) {
        throw new Error('Customer name must contain 2 to 150 characters.')
      }
    }
  }

  private validateUpdateInput(data: UpdateCustomerInput): void {
    const fields = Object.keys(data)

    if (fields.length === 0) {
      throw new Error('At least one field is required for update.')
    }

    if (data.name !== undefined &&
      (data.name.trim().length < 2 || data.name.trim().length > 150)) {
      throw new Error('Customer name must contain 2 to 150 characters.')
    }

    if (data.companyName !== undefined &&
      (data.companyName.trim().length < 2 || data.companyName.trim().length > 150)) {
      throw new Error('Company name must contain 2 to 150 characters.')
    }
  }

  private validateFilters(filters: CustomerFilters): void {
    if (!Number.isInteger(filters.page) || filters.page < 1) {
      throw new Error('Page must be at least 1.')
    }

    if (!Number.isInteger(filters.limit) || filters.limit < 1 || filters.limit > 100) {
      throw new Error('Limit must be between 1 and 100.')
    }
  }

  private normalizeCreateInput(
    data: CreateCustomerInput,
  ): CreateCustomerInput {
    const common = {
      contactPerson: data.contactPerson?.trim() || null,
      phone: data.phone?.trim() || null,
      email: data.email?.trim().toLowerCase() || null,
      address: data.address?.trim() || null,
      notes: data.notes?.trim() || null,
    }

    return data.customerType === 'individual'
      ? { ...common, customerType: 'individual', name: data.name.trim() }
      : { ...common, customerType: 'business', companyName: data.companyName.trim() }
  }

  private normalizeUpdateInput(
    data: UpdateCustomerInput,
  ): UpdateCustomerInput {
    return {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(data.companyName !== undefined ? { companyName: data.companyName.trim() } : {}),
      ...(data.contactPerson !== undefined ? { contactPerson: data.contactPerson?.trim() || null } : {}),
      ...(data.phone !== undefined ? { phone: data.phone?.trim() || null } : {}),
      ...(data.email !== undefined ? { email: data.email?.trim().toLowerCase() || null } : {}),
      ...(data.address !== undefined ? { address: data.address?.trim() || null } : {}),
      ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
    }
  }
}
