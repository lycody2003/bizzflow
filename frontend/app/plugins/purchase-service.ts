import createPurchaseApiRepository from '~/repositories/api/purchase.repository'
import { PurchaseService } from '~/services/purchase/purchase.service'

export default defineNuxtPlugin(() => {
  const repository = createPurchaseApiRepository()
  const purchaseService = new PurchaseService(repository)

  return {
    provide: {
      purchaseService,
    },
  }
})
