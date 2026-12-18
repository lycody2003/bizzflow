export type SuperAdminStatus = 'active' | 'inactive'
export type SubscriptionPlanCurrency = 'USD' | 'KHR'
export type SubscriptionBillingCycle = 'monthly' | 'yearly'
export type SuperAdminSubscriptionStatus =
  | 'none'
  | 'active'
  | 'inactive'
  | 'expired'

export interface SuperAdminUser {
  id: string
  firstName: string
  lastName: string
  email: string
  status: SuperAdminStatus
  lastLoginAt: string | null
  createdAt: string
  updatedAt: string
}

export interface SuperAdminModule {
  key: string
  label: string
  description: string
  icon: string
}

export interface SuperAdminPlan {
  id: string
  name: string
  description: string
  price: number
  currency: SubscriptionPlanCurrency
  billingCycle: SubscriptionBillingCycle
  modules: string[]
  staffLimit: number | null
  isActive: boolean
  subscriberCount: number
  createdAt: string
  updatedAt: string
}

export interface CreateSuperAdminPlanInput {
  name: string
  description: string
  price: number
  currency: SubscriptionPlanCurrency
  billingCycle: SubscriptionBillingCycle
  modules: string[]
  staffLimit: number | null
  isActive: boolean
}

export interface UpdateSuperAdminPlanInput {
  name?: string
  description?: string
  price?: number
  currency?: SubscriptionPlanCurrency
  billingCycle?: SubscriptionBillingCycle
  modules?: string[]
  staffLimit?: number | null
  isActive?: boolean
}

export interface SuperAdminSubscription {
  status: SuperAdminSubscriptionStatus
  planId: string | null
  planName: string | null
  price: number | null
  currency: SubscriptionPlanCurrency | null
  billingCycle: SubscriptionBillingCycle | null
  modules: string[]
  staffLimit: number | null
  staffCount: number
  startsAt: string | null
  endsAt: string | null
  notes: string | null
}

export interface SuperAdminBusiness {
  id: string
  name: string
  status: 'active' | 'inactive'
  logoUrl: string | null
  createdAt: string
  owner: {
    id: string
    firstName: string
    lastName: string
    email: string
  } | null
  subscription: SuperAdminSubscription
}

export interface SuperAdminPagination {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface SuperAdminBusinessList {
  items: SuperAdminBusiness[]
  pagination: SuperAdminPagination
}

export interface SuperAdminBusinessFilters {
  search?: string
  subscriptionStatus?:
    | 'all'
    | 'active'
    | 'inactive'
    | 'expired'
    | 'none'
  planId?: string
  page?: number
  limit?: number
}

export interface AssignSuperAdminSubscriptionInput {
  planId: string
  status: 'active' | 'inactive'
  endsAt?: string | null
  notes?: string | null
}

export interface SuperAdminPlanBreakdown {
  planId: string
  planName: string
  price: number
  currency: SubscriptionPlanCurrency
  billingCycle: SubscriptionBillingCycle
  isActive: boolean
  activeSubscribers: number
}

export interface SuperAdminOverview {
  totals: {
    businesses: number
    activeBusinesses: number
    plans: number
    activePlans: number
    activeSubscriptions: number
    unassignedBusinesses: number
  }
  subscriptionStatus: {
    active: number
    inactive: number
    expired: number
    none: number
  }
  mrr: {
    USD: number
    KHR: number
  }
  planBreakdown: SuperAdminPlanBreakdown[]
  expiringSoon: Array<{
    businessId: string
    businessName: string
    planName: string
    endsAt: string
    daysLeft: number
  }>
  recentBusinesses: SuperAdminBusiness[]
  generatedAt: string
}

export interface SuperAdminAuthResponse {
  user: SuperAdminUser
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: string
}

export type PlatformPaymentEnvironment = 'sandbox' | 'production'

export interface SuperAdminPaymentConfig {
  id: string
  provider: 'payway'
  environment: PlatformPaymentEnvironment
  merchantId: string
  status: 'active' | 'disabled'
  createdAt: string
  updatedAt: string
}

export interface PlatformPaymentAvailability {
  available: boolean
  environment: PlatformPaymentEnvironment
  status: 'active' | 'disabled' | 'not_configured'
}
