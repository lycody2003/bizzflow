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

export class RoleService {
  constructor(
    private readonly repository: RoleRepository,
  ) {}

  async getRoles(
    businessId: string,
    filters: RoleListFilters = {},
  ): Promise<BusinessRole[]> {
    this.validateBusinessId(businessId)

    return this.repository.findAll(businessId, {
      status: filters.status ?? 'active',
      search: filters.search?.trim() ?? '',
    })
  }

  async getRole(
    id: string,
    businessId: string,
  ): Promise<BusinessRole | null> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    return this.repository.findById(id, businessId)
  }

  async createRole(data: CreateRoleInput): Promise<BusinessRole> {
    this.validateRoleName(data.name)
    this.validateDescription(data.description)
    this.validatePermissions(data.permissions)

    return this.repository.create({
      name: data.name.trim(),
      description: data.description.trim(),
      permissions: [...new Set(data.permissions)],
    })
  }

  async updateRole(
    id: string,
    businessId: string,
    data: UpdateRoleInput,
  ): Promise<BusinessRole> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    if (data.name !== undefined) {
      this.validateRoleName(data.name)
    }

    if (data.description !== undefined) {
      this.validateDescription(data.description)
    }

    if (data.permissions !== undefined) {
      this.validatePermissions(data.permissions)
    }

    return this.repository.update(id, businessId, {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      ...(data.description !== undefined
        ? { description: data.description.trim() }
        : {}),
      ...(data.permissions !== undefined
        ? { permissions: [...new Set(data.permissions)] }
        : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    })
  }

  async deactivateRole(id: string, businessId: string): Promise<void> {
    this.validateBusinessId(businessId)
    this.validateId(id)

    await this.repository.deactivate(id, businessId)
  }

  async getPermissionCatalog(): Promise<PermissionModule[]> {
    return this.repository.getPermissionCatalog()
  }

  private validateBusinessId(businessId: string): void {
    if (!businessId?.trim()) {
      throw new Error('Business ID is required.')
    }
  }

  private validateId(id: string): void {
    if (!id?.trim()) {
      throw new Error('Role ID is required.')
    }
  }

  private validateRoleName(name: string): void {
    const normalizedName = name?.trim()

    if (!normalizedName || normalizedName.length < 2) {
      throw new Error('Role name must contain at least 2 characters.')
    }

    if (normalizedName.length > 60) {
      throw new Error('Role name cannot exceed 60 characters.')
    }
  }

  private validateDescription(description: string): void {
    if (description.length > 250) {
      throw new Error('Description cannot exceed 250 characters.')
    }
  }

  private validatePermissions(permissions: string[]): void {
    if (!Array.isArray(permissions) || permissions.length > 100) {
      throw new Error('Invalid permission selection.')
    }

    if (new Set(permissions).size !== permissions.length) {
      throw new Error('Duplicate permissions are not allowed.')
    }
  }
}
