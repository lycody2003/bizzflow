import type {
  CreateStaffInput,
  StaffListFilters,
  StaffListResult,
  StaffMember,
  UpdateStaffInput,
} from '~/types/staff'

export interface StaffRepository {
  findAll(
    businessId: string,
    filters?: StaffListFilters,
  ): Promise<StaffListResult>

  findById(id: string, businessId: string): Promise<StaffMember | null>

  create(data: CreateStaffInput): Promise<StaffMember>

  update(
    id: string,
    businessId: string,
    data: UpdateStaffInput,
  ): Promise<StaffMember>

  activate(id: string, businessId: string): Promise<StaffMember>

  deactivate(id: string, businessId: string): Promise<StaffMember>
}
