import type {
  RegistrationActionResponse,
  RegistrationListResult,
} from '~/types/registration'

interface RegistrationRequestQuery {
  [key: string]: string | number | boolean | undefined
  status?: string
  search?: string
  page?: number
  limit?: number
}

export default function useRegistrationRequestService() {
  const { request } = useApi()

  async function getRequests(
    query: RegistrationRequestQuery = {},
  ): Promise<RegistrationListResult> {
    const response = await request<RegistrationListResult>(
      '/registration-requests',
      {
        query,
        requiresAuth: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(
        response.message || 'Unable to load registration requests.',
      )
    }

    return response.data
  }

  async function approveRequest(
    requestId: string,
    roleId?: string,
  ): Promise<RegistrationActionResponse> {
    const response = await request<RegistrationActionResponse>(
      `/registration-requests/${requestId}/approve`,
      {
        method: 'POST',
        body: roleId ? { roleId } : {},
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to approve registration request.')
    }

    return response.data
  }

  async function rejectRequest(
    requestId: string,
    reason?: string,
  ): Promise<RegistrationActionResponse> {
    const response = await request<RegistrationActionResponse>(
      `/registration-requests/${requestId}/reject`,
      {
        method: 'POST',
        body: reason ? { reason } : {},
        requiresAuth: true,
        requiresCsrf: true,
      },
    )

    if (!response.success || !response.data) {
      throw new Error(response.message || 'Unable to reject registration request.')
    }

    return response.data
  }

  return { getRequests, approveRequest, rejectRequest }
}
