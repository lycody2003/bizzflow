import useSuperAdminApi from '~/composables/useSuperAdminApi'
import type {
  AssignSuperAdminSubscriptionInput,
  CreateSuperAdminPlanInput,
  SuperAdminAuthResponse,
  SuperAdminBusiness,
  SuperAdminBusinessFilters,
  SuperAdminBusinessList,
  SuperAdminModule,
  SuperAdminOverview,
  SuperAdminPaymentConfig,
  SuperAdminPlan,
  SuperAdminUser,
  PlatformPaymentEnvironment,
  UpdateSuperAdminPlanInput,
} from '~/types/superadmin'

export default function useSuperAdminService() {
  const api = useSuperAdminApi()

  async function login(email: string, password: string) {
    const response = await api.request<SuperAdminAuthResponse>(
      '/superadmin/auth/login',
      {
        method: 'POST',
        body: { email, password },
        requiresCsrf: true,
        retryOnUnauthorized: false,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to sign in.')
    }

    api.accessToken.value = response.data.accessToken
    return response.data
  }

  async function me(): Promise<SuperAdminUser> {
    const response = await api.request<SuperAdminUser>(
      '/superadmin/auth/me',
      { requiresAuth: true },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load admin profile.')
    }

    return response.data
  }

  async function refresh(): Promise<string | null> {
    return api.refreshAccessToken()
  }

  async function logout(): Promise<void> {
    try {
      await api.request<unknown>('/superadmin/auth/logout', {
        method: 'POST',
        requiresCsrf: true,
        retryOnUnauthorized: false,
      })
    } finally {
      api.accessToken.value = null
      api.clearCsrfToken()
    }
  }

  async function getOverview(): Promise<SuperAdminOverview> {
    const response = await api.request<SuperAdminOverview>(
      '/superadmin/overview',
      { requiresAuth: true },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load admin overview.')
    }

    return response.data
  }

  async function getModuleCatalog(): Promise<SuperAdminModule[]> {
    const response = await api.request<SuperAdminModule[]>(
      '/superadmin/module-catalog',
      { requiresAuth: true },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load module catalog.')
    }

    return response.data
  }

  async function getPlans(filters: {
    search?: string
    status?: 'all' | 'active' | 'inactive'
  } = {}): Promise<SuperAdminPlan[]> {
    const response = await api.request<SuperAdminPlan[]>(
      '/superadmin/plans',
      {
        query: {
          search: filters.search ?? '',
          status: filters.status ?? 'all',
        },
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load subscription plans.')
    }

    return response.data
  }

  async function createPlan(
    input: CreateSuperAdminPlanInput,
  ): Promise<SuperAdminPlan> {
    const response = await api.request<SuperAdminPlan>('/superadmin/plans', {
      method: 'POST',
      body: input,
      requiresAuth: true,
      requiresCsrf: true,
    })

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to create subscription plan.')
    }

    return response.data
  }

  async function updatePlan(
    id: string,
    input: UpdateSuperAdminPlanInput,
  ): Promise<SuperAdminPlan> {
    const response = await api.request<SuperAdminPlan>(
      `/superadmin/plans/${id}`,
      {
        method: 'PATCH',
        body: input,
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to update subscription plan.')
    }

    return response.data
  }

  async function getBusinesses(
    filters: SuperAdminBusinessFilters = {},
  ): Promise<SuperAdminBusinessList> {
    const response = await api.request<SuperAdminBusinessList>(
      '/superadmin/businesses',
      {
        query: {
          search: filters.search ?? '',
          subscriptionStatus: filters.subscriptionStatus ?? 'all',
          planId: filters.planId,
          page: filters.page ?? 1,
          limit: filters.limit ?? 20,
        },
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load businesses.')
    }

    return response.data
  }

  async function getBusiness(id: string): Promise<SuperAdminBusiness> {
    const response = await api.request<SuperAdminBusiness>(
      `/superadmin/businesses/${id}`,
      { requiresAuth: true },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load business.')
    }

    return response.data
  }

  async function assignSubscription(
    businessId: string,
    input: AssignSuperAdminSubscriptionInput,
  ): Promise<SuperAdminBusiness> {
    const response = await api.request<SuperAdminBusiness>(
      `/superadmin/businesses/${businessId}/subscription`,
      {
        method: 'PUT',
        body: input,
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to update business subscription.',
      )
    }

    return response.data
  }

  async function getPlatformPaymentConfig(
    environment: PlatformPaymentEnvironment,
  ): Promise<SuperAdminPaymentConfig | null> {
    const response = await api.request<SuperAdminPaymentConfig | null>(
      '/superadmin/payment-config',
      {
        query: { environment },
        requiresAuth: true,
      },
    )

    if (!response.success) {
      throw new Error(
        response.message || 'Unable to load platform payment configuration.',
      )
    }

    return response.data ?? null
  }

  async function savePlatformPaymentConfig(input: {
    environment: PlatformPaymentEnvironment
    merchantId: string
    apiKey: string
  }): Promise<SuperAdminPaymentConfig> {
    const response = await api.request<SuperAdminPaymentConfig>(
      '/superadmin/payment-config',
      {
        method: 'PUT',
        body: input,
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to save platform payment configuration.',
      )
    }

    return response.data
  }

  async function activatePlatformPaymentConfig(
    environment: PlatformPaymentEnvironment,
  ): Promise<SuperAdminPaymentConfig> {
    const response = await api.request<SuperAdminPaymentConfig>(
      '/superadmin/payment-config/activate',
      {
        method: 'POST',
        body: { environment },
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to activate platform payment integration.',
      )
    }

    return response.data
  }

  async function deactivatePlatformPaymentConfig(
    environment: PlatformPaymentEnvironment,
  ): Promise<SuperAdminPaymentConfig> {
    const response = await api.request<SuperAdminPaymentConfig>(
      '/superadmin/payment-config/deactivate',
      {
        method: 'POST',
        body: { environment },
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to deactivate platform payment integration.',
      )
    }

    return response.data
  }

  return {
    login,
    me,
    refresh,
    logout,
    getOverview,
    getModuleCatalog,
    getPlans,
    createPlan,
    updatePlan,
    getBusinesses,
    getBusiness,
    assignSubscription,
    getPlatformPaymentConfig,
    savePlatformPaymentConfig,
    activatePlatformPaymentConfig,
    deactivatePlatformPaymentConfig,
  }
}
