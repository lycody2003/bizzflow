import type {
  BusinessPaymentConfigRepository,
  BusinessPaymentConfiguration,
  PaymentAvailability,
  PaymentEnvironment,
  SaveBusinessPaymentConfigurationInput,
} from '@repositories/contracts/business-payment-config.repository'

export default function createBusinessPaymentConfigRepository(): BusinessPaymentConfigRepository {
  const { request } = useApi()
  const endpoint = '/businesses/me/payment-config'

  async function get(
    environment: PaymentEnvironment,
  ): Promise<BusinessPaymentConfiguration | null> {
    const response = await request<BusinessPaymentConfiguration | null>(
      `${endpoint}?environment=${environment}`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    )

    if (!response.success) {
      throw new Error(response.message || 'Unable to load PayWay configuration.')
    }

    return response.data ?? null
  }

  async function save(
    input: SaveBusinessPaymentConfigurationInput,
  ): Promise<BusinessPaymentConfiguration> {
    const response = await request<BusinessPaymentConfiguration>(endpoint, {
      method: 'PUT',
      body: input,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to save PayWay credentials.')
    }

    return response.data
  }

  async function getStatus(): Promise<PaymentAvailability> {
    const response = await request<PaymentAvailability>(
      `${endpoint}/status`,
      {
        method: 'GET',
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to check PayWay availability.',
      )
    }

    return response.data
  }

  async function activate(
    environment: PaymentEnvironment,
  ): Promise<BusinessPaymentConfiguration> {
    const response = await request<BusinessPaymentConfiguration>(
      `${endpoint}/activate`,
      {
        method: 'POST',
        body: { environment },
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to verify and activate PayWay.',
      )
    }

    return response.data
  }

  async function deactivate(
    environment: PaymentEnvironment,
  ): Promise<BusinessPaymentConfiguration> {
    const response = await request<BusinessPaymentConfiguration>(
      `${endpoint}/deactivate`,
      {
        method: 'POST',
        body: { environment },
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to deactivate PayWay.',
      )
    }

    return response.data
  }

  return { get, getStatus, save, activate, deactivate }
}
