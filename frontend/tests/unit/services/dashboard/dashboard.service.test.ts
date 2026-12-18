import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DashboardService } from '../../../../app/services/dashboard/dashboard.service'
import type { DashboardRepository } from '../../../../app/repositories/contracts/dashboard.repository'

describe('DashboardService', () => {
  let repository: DashboardRepository
  let service: DashboardService

  beforeEach(() => {
    repository = {
      getOverview: vi.fn(),
    } as unknown as DashboardRepository

    service = new DashboardService(repository)
  })

  it('sends a valid dashboard filter to the repository', async () => {
    const response = { range: { currency: 'USD' } } as never
    vi.mocked(repository.getOverview).mockResolvedValue(response)

    const filters = {
      from: '2026-11-19',
      to: '2026-12-18',
      currency: 'USD' as const,
    }

    await expect(service.getOverview(filters)).resolves.toBe(response)
    expect(repository.getOverview).toHaveBeenCalledWith(filters)
  })

  it('rejects invalid date strings', async () => {
    await expect(
      service.getOverview({
        from: '2026-13-40',
        to: '2026-12-18',
        currency: 'USD',
      }),
    ).rejects.toThrow('Dashboard dates must be valid YYYY-MM-DD values.')

    expect(repository.getOverview).not.toHaveBeenCalled()
  })

  it('rejects a reversed date range', async () => {
    await expect(
      service.getOverview({
        from: '2026-12-18',
        to: '2026-11-19',
        currency: 'USD',
      }),
    ).rejects.toThrow('Dashboard start date cannot be after the end date.')

    expect(repository.getOverview).not.toHaveBeenCalled()
  })

  it('rejects an unsupported currency', async () => {
    await expect(
      service.getOverview({
        from: '2026-11-19',
        to: '2026-12-18',
        currency: 'EUR' as never,
      }),
    ).rejects.toThrow('Unsupported dashboard currency.')

    expect(repository.getOverview).not.toHaveBeenCalled()
  })
})
