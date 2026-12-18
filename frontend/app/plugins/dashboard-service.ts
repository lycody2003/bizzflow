import createDashboardApiRepository from '~/repositories/api/dashboard.repository'
import { DashboardService } from '~/services/dashboard/dashboard.service'

export default defineNuxtPlugin(() => {
  const repository = createDashboardApiRepository()
  const dashboardService = new DashboardService(repository)

  return {
    provide: {
      dashboardService,
    },
  }
})
