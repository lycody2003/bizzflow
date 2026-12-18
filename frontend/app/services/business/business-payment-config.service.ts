import createBusinessPaymentConfigRepository from '@repositories/api/business-payment-config.repository'

import type {
  BusinessPaymentConfigRepository,
  BusinessPaymentConfiguration,
  PaymentAvailability,
  PaymentEnvironment,
  SaveBusinessPaymentConfigurationInput,
} from '@repositories/contracts/business-payment-config.repository'

export default function useBusinessPaymentConfigService(
  repository: BusinessPaymentConfigRepository = createBusinessPaymentConfigRepository(),
) {
  function get(
    environment: PaymentEnvironment,
  ): Promise<BusinessPaymentConfiguration | null> {
    return repository.get(environment)
  }

  function getStatus(): Promise<PaymentAvailability> {
    return repository.getStatus()
  }

  function save(
    input: SaveBusinessPaymentConfigurationInput,
  ): Promise<BusinessPaymentConfiguration> {
    const merchantId = input.merchantId.trim()

    if (merchantId.length < 1 || merchantId.length > 30) {
      throw new Error('Merchant ID must be between 1 and 30 characters.')
    }

    if (!input.apiKey.trim() || input.apiKey.length > 500) {
      throw new Error('API Key is required and must not exceed 500 characters.')
    }

    return repository.save({
      environment: input.environment,
      merchantId,
      apiKey: input.apiKey,
    })
  }

  function activate(
    environment: PaymentEnvironment,
  ): Promise<BusinessPaymentConfiguration> {
    return repository.activate(environment)
  }

  function deactivate(
    environment: PaymentEnvironment,
  ): Promise<BusinessPaymentConfiguration> {
    return repository.deactivate(environment)
  }

  return { get, getStatus, save, activate, deactivate }
}
