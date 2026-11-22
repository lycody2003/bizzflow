import type {
  CurrencySettings,
  UpdateCurrencySettingsInput,
  ExchangeRate,
  CreateExchangeRateInput,
  PaginatedExchangeRates,
  ExchangeRateListFilters,
} from '@app-types/currency'

import type {
  CurrencyRepository,
} from '@repositories/contracts/currency.repository'

interface BackendCurrencySettings {
  _id: string
  businessId: string
  baseCurrency: 'USD'
  supportedCurrencies: ('USD' | 'KHR')[]
  timezone: string
  khrRounding: 'nearest_integer'
  createdAt: string
  updatedAt: string
}

interface BackendExchangeRate {
  _id: string
  businessId: string
  baseCurrency: 'USD'
  targetCurrency: 'KHR'
  rate: string | number
  effectiveAt: string
  provider: 'manual'
  createdBy: string
  note?: string
  createdAt: string
  updatedAt: string
}

interface BackendPaginatedExchangeRates {
  items: BackendExchangeRate[]
  pagination: PaginatedExchangeRates['pagination']
}

function mapCurrencySettings(
  data: BackendCurrencySettings,
): CurrencySettings {
  return {
    id: data._id,
    businessId: String(data.businessId),
    baseCurrency: data.baseCurrency,
    supportedCurrencies: data.supportedCurrencies,
    timezone: data.timezone,
    khrRounding: data.khrRounding,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

function normalizeRate(rate: unknown): string {
  if (typeof rate === 'string' || typeof rate === 'number') {
    return String(rate)
  }

  if (rate && typeof rate === 'object') {
    const decimalValue = (rate as Record<string, unknown>)['$numberDecimal']

    if (typeof decimalValue === 'string') {
      return decimalValue
    }
  }

  throw new Error('Invalid exchange rate format received from API.')
}

function mapExchangeRate(
  data: BackendExchangeRate,
): ExchangeRate {
  return {
    id: data._id,
    businessId: String(data.businessId),
    baseCurrency: data.baseCurrency,
    targetCurrency: data.targetCurrency,
    rate: normalizeRate(data.rate),
    effectiveAt: data.effectiveAt,
    provider: data.provider,
    createdBy: String(data.createdBy),
    note: data.note,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

export default function createCurrencyApiRepository(): CurrencyRepository {
  const { request } = useApi()

  async function getSettings(): Promise<CurrencySettings> {
    const response = await request<BackendCurrencySettings>('/currency', {
      method: 'GET',
      requiresAuth: true,
    })

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to load currency settings.',
      )
    }

    return mapCurrencySettings(response.data)
  }

  async function updateSettings(
    data: UpdateCurrencySettingsInput,
  ): Promise<CurrencySettings> {
    const response = await request<BackendCurrencySettings>(
      '/currency/settings',
      {
        method: 'PATCH',
        body: data,
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to update currency settings.',
      )
    }

    return mapCurrencySettings(response.data)
  }

  async function getCurrentExchangeRate(): Promise<ExchangeRate> {
    const response = await request<BackendExchangeRate>(
      '/currency/rates/current',
      {
        method: 'GET',
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to load current exchange rate.',
      )
    }

    return mapExchangeRate(response.data)
  }

  async function getExchangeRates(
    filters: ExchangeRateListFilters = {},
  ): Promise<PaginatedExchangeRates> {
    const response = await request<BackendPaginatedExchangeRates>(
      '/currency/rates',
      {
        method: 'GET',
        query: {
          page: filters.page ?? 1,
          limit: filters.limit ?? 10,
          ...(filters.from ? { from: filters.from } : {}),
          ...(filters.to ? { to: filters.to } : {}),
        },
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to load exchange rate history.',
      )
    }

    return {
      items: response.data.items.map(mapExchangeRate),
      pagination: response.data.pagination,
    }
  }

  async function createExchangeRate(
    data: CreateExchangeRateInput,
  ): Promise<ExchangeRate> {
    const response = await request<BackendExchangeRate>(
      '/currency/rates',
      {
        method: 'POST',
        body: data,
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to create exchange rate.',
      )
    }

    return mapExchangeRate(response.data)
  }

  return {
    getSettings,
    updateSettings,
    getCurrentExchangeRate,
    getExchangeRates,
    createExchangeRate,
  }
}
