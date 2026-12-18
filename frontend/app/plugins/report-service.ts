import createReportApiRepository from '~/repositories/api/report.repository'
import { ReportService } from '~/services/reports/report.service'

export default defineNuxtPlugin(() => {
  const repository = createReportApiRepository()
  const reportService = new ReportService(repository)

  return {
    provide: {
      reportService,
    },
  }
})
