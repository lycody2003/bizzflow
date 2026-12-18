import createRoleApiRepository from '../repositories/api/role.repository'
import { RoleService } from '../services/role/role.service'

export default defineNuxtPlugin(() => {
  const repository = createRoleApiRepository()
  const roleService = new RoleService(repository)

  return {
    provide: {
      roleService,
    },
  }
})
