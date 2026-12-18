export type PaymentEnvironment = 'sandbox' | 'production'
export type PaymentConfigStatus = 'active' | 'disabled'
export type PaymentAvailabilityStatus =
  | 'active'
  | 'disabled'
  | 'not_configured'

export interface BusinessPaymentConfiguration {
  id: string
  provider: 'payway'
  environment: PaymentEnvironment
  merchantId: string
  status: PaymentConfigStatus
  createdAt: string
  updatedAt: string
}

export interface SaveBusinessPaymentConfigurationInput {
  environment: PaymentEnvironment
  merchantId: string
  apiKey: string
}

export interface PaymentAvailability {
  available: boolean
  environment: PaymentEnvironment
  status: PaymentAvailabilityStatus
}

export interface BusinessPaymentConfigRepository {
  get(environment: PaymentEnvironment): Promise<BusinessPaymentConfiguration | null>
  getStatus(): Promise<PaymentAvailability>
  save(input: SaveBusinessPaymentConfigurationInput): Promise<BusinessPaymentConfiguration>
  activate(environment: PaymentEnvironment): Promise<BusinessPaymentConfiguration>
  deactivate(environment: PaymentEnvironment): Promise<BusinessPaymentConfiguration>
}
