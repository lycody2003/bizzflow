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

export class CurrencyService {
  constructor(
    private readonly repository: CurrencyRepository,
  ) {}

  async getSettings(): Promise<CurrencySettings> {
    return this.repository.getSettings()
  }

  async updateSettings(
    data: UpdateCurrencySettingsInput,
  ): Promise<CurrencySettings> {
    if (data.timezone !== undefined) {
      this.validateTimezone(data.timezone)
    }

    const normalizedData: UpdateCurrencySettingsInput = {
      ...(data.timezone !== undefined
        ? { timezone: data.timezone.trim() }
        : {}),
    }

    return this.repository.updateSettings(normalizedData)
  }

  async getCurrentExchangeRate(): Promise<ExchangeRate> {
    return this.repository.getCurrentExchangeRate()
  }

  async getExchangeRates(
    filters: ExchangeRateListFilters = {},
  ): Promise<PaginatedExchangeRates> {
    this.validateFilters(filters)

    return this.repository.getExchangeRates(filters)
  }

  async createExchangeRate(
    data: CreateExchangeRateInput,
  ): Promise<ExchangeRate> {
    this.validateRate(data.rate)
    this.validateEffectiveAt(data.effectiveAt)

    if (data.note !== undefined) {
      this.validateNote(data.note)
    }

    const normalizedData: CreateExchangeRateInput = {
      rate: data.rate,
      effectiveAt: data.effectiveAt,
      ...(data.note !== undefined
        ? { note: data.note.trim() }
        : {}),
    }

    return this.repository.createExchangeRate(normalizedData)
  }

  private validateTimezone(timezone: string): void {
    const normalizedTimezone = timezone?.trim()

    if (!normalizedTimezone) {
      throw new Error('Timezone is required.')
    }

    if (normalizedTimezone.length > 100) {
      throw new Error('Timezone cannot exceed 100 characters.')
    }
  }

  private validateRate(rate: number): void {
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('Exchange rate must be a positive number.')
    }
  }

  private validateEffectiveAt(effectiveAt: string): void {
    if (
      !effectiveAt ||
      !Number.isFinite(new Date(effectiveAt).getTime())
    ) {
      throw new Error('A valid effective date is required.')
    }
  }

  private validateNote(note: string): void {
    if (note.length > 500) {
      throw new Error('Note cannot exceed 500 characters.')
    }
  }

  private validateFilters(filters: ExchangeRateListFilters): void {
    if (
      filters.page !== undefined &&
      (!Number.isInteger(filters.page) || filters.page < 1)
    ) {
      throw new Error('Page must be a positive integer.')
    }

    if (
      filters.limit !== undefined &&
      (!Number.isInteger(filters.limit) ||
        filters.limit < 1 ||
        filters.limit > 100)
    ) {
      throw new Error('Limit must be between 1 and 100.')
    }

    if (filters.from && !Number.isFinite(new Date(filters.from).getTime())) {
      throw new Error('Invalid start date.')
    }

    if (filters.to && !Number.isFinite(new Date(filters.to).getTime())) {
      throw new Error('Invalid end date.')
    }

    if (
      filters.from &&
      filters.to &&
      new Date(filters.from) > new Date(filters.to)
    ) {
      throw new Error('Start date must be before or equal to end date.')
    }
  }
}
