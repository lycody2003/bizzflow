import createCurrencyApiRepository from '@repositories/api/currency.repository'
import { CurrencyService } from '@services/currency/currency.service'

export default defineNuxtPlugin(() => {
  const repository = createCurrencyApiRepository()
  const currencyService = new CurrencyService(repository)

  return {
    provide: {
      currencyService,
    },
  }
})
