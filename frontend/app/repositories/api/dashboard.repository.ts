import type { DashboardRepository } from '~/repositories/contracts/dashboard.repository'
import type {
  DashboardFilters,
  DashboardOverview,
} from '~/types/dashboard'

export default function createDashboardApiRepository(): DashboardRepository {
  const { request } = useApi()

  async function getOverview(
    filters: Required<DashboardFilters>,
  ): Promise<DashboardOverview> {
    const response = await request<DashboardOverview>(
      '/dashboard/overview',
      {
        method: 'GET',
        query: {
          from: filters.from,
          to: filters.to,
          currency: filters.currency,
        },
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load the dashboard.')
    }

    return response.data
  }

  return { getOverview }
}
