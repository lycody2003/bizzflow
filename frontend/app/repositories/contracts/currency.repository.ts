import type {
  CurrencySettings,
  UpdateCurrencySettingsInput,
  ExchangeRate,
  CreateExchangeRateInput,
  PaginatedExchangeRates,
  ExchangeRateListFilters,
} from '@app-types/currency'

export interface CurrencyRepository {
  getSettings(): Promise<CurrencySettings>

  updateSettings(
    data: UpdateCurrencySettingsInput,
  ): Promise<CurrencySettings>

  getCurrentExchangeRate(): Promise<ExchangeRate>

  getExchangeRates(
    filters?: ExchangeRateListFilters,
  ): Promise<PaginatedExchangeRates>

  createExchangeRate(
    data: CreateExchangeRateInput,
  ): Promise<ExchangeRate>
}
