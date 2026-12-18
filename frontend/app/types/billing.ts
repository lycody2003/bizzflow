import type { AuthSubscription } from '~/types/auth'
import type {
  PlatformPaymentAvailability,
  SubscriptionBillingCycle,
  SubscriptionPlanCurrency,
} from '~/types/superadmin'

export interface BillingPlan {
  id: string
  name: string
  description: string
  price: number
  currency: SubscriptionPlanCurrency
  billingCycle: SubscriptionBillingCycle
  modules: string[]
  staffLimit: number | null
}

export interface BillingPayment {
  id: string
  planId: string
  planName: string
  billingCycle: SubscriptionBillingCycle
  amount: number
  currency: SubscriptionPlanCurrency
  status: string
  qrString: string | null
  qrImage: string | null
  abapayDeeplink: string | null
  checkoutQrUrl: string | null
  expiresAt: string | null
  verifiedAt: string | null
  subscriptionPeriodEnd: string | null
  merchantTransactionId: string | null
  createdAt: string
}

export interface BillingPaymentHistory {
  id: string
  planId: string
  planName: string
  billingCycle: SubscriptionBillingCycle
  amount: number
  currency: SubscriptionPlanCurrency
  status: string
  createdAt: string
  verifiedAt: string | null
  subscriptionPeriodEnd: string | null
}

export interface BillingModule {
  key: string
  label: string
  description: string
  icon: string
}

export interface SubscriptionBillingOverview {
  current: AuthSubscription
  plans: BillingPlan[]
  payment: PlatformPaymentAvailability
  pendingPayment: BillingPayment | null
  payments: BillingPaymentHistory[]
  moduleCatalog: BillingModule[]
  generatedAt: string
}

export interface SubscriptionPaymentResult {
  payment: BillingPayment
  subscription: AuthSubscription
  providerPaymentStatus?: string | null
}
