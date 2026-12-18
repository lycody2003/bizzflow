import { beforeEach, describe, expect, it, vi } from 'vitest'

import { StaffService } from '../../../../app/services/staff/staff.service'
import type { StaffRepository } from '../../../../app/repositories/contracts/staff.repository'

const staff = {
  id: 'staff-1',
  firstName: 'Staff',
  lastName: 'Member',
  email: 'staff@example.com',
  status: 'active' as const,
  roleId: 'role-1',
  role: null,
  lastLoginAt: null,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
}

describe('StaffService', () => {
  let repository: StaffRepository
  let service: StaffService

  beforeEach(() => {
    repository = {
      findAll: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      activate: vi.fn(),
      deactivate: vi.fn(),
    } as unknown as StaffRepository

    service = new StaffService(repository)
  })

  it('passes normalized staff filters to the repository', async () => {
    vi.mocked(repository.findAll).mockResolvedValue({
      items: [],
      pagination: { total: 0, page: 1, limit: 10, totalPages: 0 },
    })

    await service.getStaff('business-1', {
      search: '  staff  ',
      status: 'active',
      page: 1,
      limit: 10,
    })

    expect(repository.findAll).toHaveBeenCalledWith('business-1', {
      search: 'staff',
      status: 'active',
      page: 1,
      limit: 10,
    })
  })

  it('validates and normalizes a new staff account', async () => {
    vi.mocked(repository.create).mockResolvedValue(staff)

    await service.createStaff({
      firstName: ' Staff ',
      lastName: ' Member ',
      email: ' STAFF@Example.com ',
      password: 'Password123!',
      roleId: 'role-1',
    })

    expect(repository.create).toHaveBeenCalledWith({
      firstName: 'Staff',
      lastName: 'Member',
      email: 'staff@example.com',
      password: 'Password123!',
      roleId: 'role-1',
    })
  })

  it('rejects invalid staff credentials before calling the API', async () => {
    await expect(
      service.createStaff({
        firstName: 'Staff',
        lastName: 'Member',
        email: 'not-an-email',
        password: 'short',
        roleId: 'role-1',
      }),
    ).rejects.toThrow('Please enter a valid email address.')

    expect(repository.create).not.toHaveBeenCalled()
  })

  it('requires a password reset to have at least eight characters', async () => {
    await expect(
      service.updateStaff('staff-1', 'business-1', { password: 'short' }),
    ).rejects.toThrow('Password must be between 8 and 72 characters.')

    expect(repository.update).not.toHaveBeenCalled()
  })

  it('normalizes updates and allows activation changes', async () => {
    vi.mocked(repository.update).mockResolvedValue(staff)

    await service.updateStaff('staff-1', 'business-1', {
      firstName: ' Updated ',
      password: 'NewPassword123!',
      roleId: 'role-2',
      status: 'inactive',
    })

    expect(repository.update).toHaveBeenCalledWith('staff-1', 'business-1', {
      firstName: 'Updated',
      password: 'NewPassword123!',
      roleId: 'role-2',
      status: 'inactive',
    })
  })

  it('delegates activate and deactivate to the repository', async () => {
    vi.mocked(repository.activate).mockResolvedValue(staff)
    vi.mocked(repository.deactivate).mockResolvedValue(staff)

    await service.activateStaff('staff-1', 'business-1')
    await service.deactivateStaff('staff-1', 'business-1')

    expect(repository.activate).toHaveBeenCalledWith('staff-1', 'business-1')
    expect(repository.deactivate).toHaveBeenCalledWith('staff-1', 'business-1')
  })
})
