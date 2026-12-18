import createStaffApiRepository from '~/repositories/api/staff.repository'
import { StaffService } from '~/services/staff/staff.service'

export default defineNuxtPlugin(() => {
  const repository = createStaffApiRepository()
  const staffService = new StaffService(repository)

  return {
    provide: {
      staffService,
    },
  }
})
