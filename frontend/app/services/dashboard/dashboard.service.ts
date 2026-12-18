import type { DashboardRepository } from '~/repositories/contracts/dashboard.repository'
import type {
  DashboardFilters,
  DashboardOverview,
} from '~/types/dashboard'

export class DashboardService {
  constructor(private readonly repository: DashboardRepository) {}

  async getOverview(
    filters: Required<DashboardFilters>,
  ): Promise<DashboardOverview> {
    if (!this.isValidDate(filters.from) || !this.isValidDate(filters.to)) {
      throw new Error('Dashboard dates must be valid YYYY-MM-DD values.')
    }

    if (filters.from > filters.to) {
      throw new Error('Dashboard start date cannot be after the end date.')
    }

    if (!['USD', 'KHR'].includes(filters.currency)) {
      throw new Error('Unsupported dashboard currency.')
    }

    return this.repository.getOverview(filters)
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
