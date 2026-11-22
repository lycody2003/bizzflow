export type CurrencyCode = 'USD' | 'KHR'

export interface CurrencySettings {
  id: string
  businessId: string
  baseCurrency: 'USD'
  supportedCurrencies: CurrencyCode[]
  timezone: string
  khrRounding: 'nearest_integer'
  createdAt: string
  updatedAt: string
}

export interface UpdateCurrencySettingsInput {
  timezone?: string
}

export interface ExchangeRate {
  id: string
  businessId: string
  baseCurrency: 'USD'
  targetCurrency: 'KHR'
  rate: string
  effectiveAt: string
  provider: 'manual'
  createdBy: string
  note?: string
  createdAt: string
  updatedAt: string
}

export interface CreateExchangeRateInput {
  rate: number
  effectiveAt: string
  note?: string
}

export interface CurrencyPagination {
  currentPage: number
  limit: number
  totalItems: number
  totalPages: number
}

export interface PaginatedExchangeRates {
  items: ExchangeRate[]
  pagination: CurrencyPagination
}

export interface ExchangeRateListFilters {
  page?: number
  limit?: number
  from?: string
  to?: string
}
