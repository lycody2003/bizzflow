import createCustomerApiRepository from '@repositories/api/customer.repository'
import { CustomerService } from '@services/customer/customer.service'

export default defineNuxtPlugin(() => {
  const repository = createCustomerApiRepository()
  const customerService = new CustomerService(repository)

  return {
    provide: {
      customerService,
    },
  }
})
