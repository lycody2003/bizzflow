import type { ReportRepository } from '~/repositories/contracts/report.repository'
import type { ReportFilters, ReportResponse } from '~/types/reports'

export class ReportService {
  constructor(private readonly repository: ReportRepository) {}

  async getReport(
    filters: Required<ReportFilters>,
  ): Promise<ReportResponse> {
    if (!this.isValidDate(filters.from) || !this.isValidDate(filters.to)) {
      throw new Error('Report dates must be valid YYYY-MM-DD values.')
    }

    if (filters.from > filters.to) {
      throw new Error('Report start date cannot be after the end date.')
    }

    if (!['USD', 'KHR'].includes(filters.currency)) {
      throw new Error('Unsupported report currency.')
    }

    return this.repository.get(filters)
  }

  private isValidDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

    const date = new Date(`${value}T00:00:00.000Z`)
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    )
  }
}
