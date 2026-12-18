import type { ReportRepository } from '~/repositories/contracts/report.repository'
import type { ReportFilters, ReportResponse } from '~/types/reports'

export default function createReportApiRepository(): ReportRepository {
  const { request } = useApi()

  async function get(
    filters: Required<ReportFilters>,
  ): Promise<ReportResponse> {
    const response = await request<ReportResponse>('/reports', {
      method: 'GET',
      query: {
        from: filters.from,
        to: filters.to,
        currency: filters.currency,
      },
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load the report.')
    }

    return response.data
  }

  return { get }
}
