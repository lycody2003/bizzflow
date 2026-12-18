import type {
  BusinessRole,
  CreateRoleInput,
  UpdateRoleInput,
  RoleListFilters,
  PermissionModule,
} from '@app-types/role'

export interface RoleRepository {
  findAll(
    businessId: string,
    filters?: RoleListFilters,
  ): Promise<BusinessRole[]>

  findById(
    id: string,
    businessId: string,
  ): Promise<BusinessRole | null>

  create(data: CreateRoleInput): Promise<BusinessRole>

  update(
    id: string,
    businessId: string,
    data: UpdateRoleInput,
  ): Promise<BusinessRole>

  deactivate(
    id: string,
    businessId: string,
  ): Promise<void>

  getPermissionCatalog(): Promise<PermissionModule[]>
}
