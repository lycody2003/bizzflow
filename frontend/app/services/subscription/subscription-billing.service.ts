import type {
  SubscriptionBillingOverview,
  SubscriptionPaymentResult,
} from '~/types/billing'

export default function useSubscriptionBillingService() {
  const { request } = useApi()

  async function getOverview(): Promise<SubscriptionBillingOverview> {
    const response = await request<SubscriptionBillingOverview>(
      '/subscription',
      { requiresAuth: true },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to load subscription details.')
    }

    return response.data
  }

  async function checkout(
    planId: string,
    idempotencyKey: string,
  ): Promise<SubscriptionPaymentResult> {
    const response = await request<SubscriptionPaymentResult>(
      '/subscription/checkout',
      {
        method: 'POST',
        body: { planId, idempotencyKey },
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to start subscription payment.')
    }

    return response.data
  }

  async function verifyPayment(
    paymentId: string,
  ): Promise<SubscriptionPaymentResult> {
    const response = await request<SubscriptionPaymentResult>(
      `/subscription/payments/${paymentId}/verify`,
      {
        method: 'POST',
        body: {},
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to check subscription payment status.',
      )
    }

    return response.data
  }

  async function cancelPayment(
    paymentId: string,
  ): Promise<SubscriptionPaymentResult> {
    const response = await request<SubscriptionPaymentResult>(
      `/subscription/payments/${paymentId}/cancel`,
      {
        method: 'POST',
        body: {},
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to cancel subscription payment.')
    }

    return response.data
  }

  return { getOverview, checkout, verifyPayment, cancelPayment }
}
