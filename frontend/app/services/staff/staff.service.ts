import type { StaffRepository } from '~/repositories/contracts/staff.repository'
import type {
  CreateStaffInput,
  StaffListFilters,
  StaffListResult,
  StaffMember,
  UpdateStaffInput,
} from '~/types/staff'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export class StaffService {
  constructor(private readonly repository: StaffRepository) {}

  async getStaff(
    businessId: string,
    filters: StaffListFilters = {},
  ): Promise<StaffListResult> {
    this.validateBusinessId(businessId)

    if (
      filters.page !== undefined &&
      (!Number.isInteger(filters.page) || filters.page < 1)
    ) {
      throw new Error('Page must be at least 1.')
    }

    if (
      filters.limit !== undefined &&
      (!Number.isInteger(filters.limit) ||
        filters.limit < 1 ||
        filters.limit > 100)
    ) {
      throw new Error('Limit must be between 1 and 100.')
    }

    return this.repository.findAll(businessId, {
      ...filters,
      search: filters.search?.trim() ?? '',
    })
  }

  async createStaff(data: CreateStaffInput): Promise<StaffMember> {
    this.validateName(data.firstName, 'First name')
    this.validateName(data.lastName, 'Last name')
    this.validateEmail(data.email)
    this.validatePassword(data.password)

    if (!data.roleId?.trim()) {
      throw new Error('Please select a role for this staff member.')
    }

    return this.repository.create({
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      email: data.email.trim().toLowerCase(),
      password: data.password,
      roleId: data.roleId.trim(),
    })
  }

  async updateStaff(
    id: string,
    businessId: string,
    data: UpdateStaffInput,
  ): Promise<StaffMember> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    if (!data || Object.keys(data).length === 0) {
      throw new Error('At least one field is required for update.')
    }

    const normalized: UpdateStaffInput = {}

    if (data.firstName !== undefined) {
      this.validateName(data.firstName, 'First name')
      normalized.firstName = data.firstName.trim()
    }

    if (data.lastName !== undefined) {
      this.validateName(data.lastName, 'Last name')
      normalized.lastName = data.lastName.trim()
    }

    if (data.email !== undefined) {
      this.validateEmail(data.email)
      normalized.email = data.email.trim().toLowerCase()
    }

    if (data.password !== undefined) {
      this.validatePassword(data.password)
      normalized.password = data.password
    }

    if (data.roleId !== undefined) {
      if (!data.roleId.trim()) {
        throw new Error('Please select a role for this staff member.')
      }
      normalized.roleId = data.roleId.trim()
    }

    if (data.status !== undefined) {
      if (!['active', 'inactive'].includes(data.status)) {
        throw new Error('Invalid staff status.')
      }
      normalized.status = data.status
    }

    return this.repository.update(id, businessId, normalized)
  }

  async activateStaff(id: string, businessId: string): Promise<StaffMember> {
    this.validateBusinessId(businessId)
    this.validateId(id)
    return this.repository.activate(id, businessId)
  }

  async deactivateStaff(id: string, businessId: string): Promise<StaffMember> {
    this.validateBusinessId(businessId)
    this.validateId(id)
    return this.repository.deactivate(id, businessId)
  }

  private validateBusinessId(businessId: string): void {
    if (!businessId?.trim()) {
      throw new Error('Business ID is required.')
    }
  }

  private validateId(id: string): void {
    if (!id?.trim()) {
      throw new Error('Staff ID is required.')
    }
  }

  private validateName(value: string, label: string): void {
    const name = value?.trim()

    if (!name || name.length < 1 || name.length > 100) {
      throw new Error(`${label} must be between 1 and 100 characters.`)
    }
  }

  private validateEmail(email: string): void {
    if (!email?.trim() || !EMAIL_PATTERN.test(email.trim()) || email.length > 254) {
      throw new Error('Please enter a valid email address.')
    }
  }

  private validatePassword(password: string): void {
    if (!password || password.length < 8 || password.length > 72) {
      throw new Error('Password must be between 8 and 72 characters.')
    }
  }
}
