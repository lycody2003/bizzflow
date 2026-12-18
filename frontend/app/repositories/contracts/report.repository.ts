import type { ReportFilters, ReportResponse } from '~/types/reports'

export interface ReportRepository {
  get(filters: Required<ReportFilters>): Promise<ReportResponse>
}
