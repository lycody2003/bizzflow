import createSaleApiRepository from '~/repositories/api/sale.repository'
import { SaleService } from '~/services/sale/sale.service'

export default defineNuxtPlugin(() => {
  const repository = createSaleApiRepository()
  const saleService = new SaleService(repository)

  return {
    provide: {
      saleService,
    },
  }
})
