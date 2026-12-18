import type {
  DashboardFilters,
  DashboardOverview,
} from '~/types/dashboard'

export interface DashboardRepository {
  getOverview(
    filters: Required<DashboardFilters>,
  ): Promise<DashboardOverview>
}
