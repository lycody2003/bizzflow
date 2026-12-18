import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ReportService } from '../../../../app/services/reports/report.service'
import type { ReportRepository } from '../../../../app/repositories/contracts/report.repository'

describe('ReportService', () => {
  let repository: ReportRepository
  let service: ReportService

  beforeEach(() => {
    repository = {
      get: vi.fn(),
    } as unknown as ReportRepository

    service = new ReportService(repository)
  })

  it('sends a valid report filter to the repository', async () => {
    const response = { range: { currency: 'USD' } } as never
    vi.mocked(repository.get).mockResolvedValue(response)

    const filters = {
      from: '2026-12-01',
      to: '2026-12-18',
      currency: 'USD' as const,
    }

    await expect(service.getReport(filters)).resolves.toBe(response)
    expect(repository.get).toHaveBeenCalledWith(filters)
  })

  it('rejects invalid date strings', async () => {
    await expect(
      service.getReport({
        from: '2026-13-40',
        to: '2026-12-18',
        currency: 'USD',
      }),
    ).rejects.toThrow('Report dates must be valid YYYY-MM-DD values.')

    expect(repository.get).not.toHaveBeenCalled()
  })

  it('rejects a reversed date range', async () => {
    await expect(
      service.getReport({
        from: '2026-12-18',
        to: '2026-12-01',
        currency: 'USD',
      }),
    ).rejects.toThrow('Report start date cannot be after the end date.')

    expect(repository.get).not.toHaveBeenCalled()
  })

  it('rejects an unsupported currency', async () => {
    await expect(
      service.getReport({
        from: '2026-12-01',
        to: '2026-12-18',
        currency: 'EUR' as never,
      }),
    ).rejects.toThrow('Unsupported report currency.')

    expect(repository.get).not.toHaveBeenCalled()
  })
})
