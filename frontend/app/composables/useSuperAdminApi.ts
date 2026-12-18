import type { ApiResponse } from '~/types/auth'

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: object
  query?: Record<string, string | number | boolean | undefined>
  requiresCsrf?: boolean
  requiresAuth?: boolean
  retryOnUnauthorized?: boolean
}

let refreshPromise: Promise<string | null> | null = null

export default function useSuperAdminApi() {
  const config = useRuntimeConfig()
  const api = useApi()

  const accessToken = useState<string | null>(
    'superadmin-access-token',
    () => null,
  )

  async function refreshAccessToken(): Promise<string | null> {
    if (import.meta.server) return null
    if (refreshPromise) return refreshPromise

    refreshPromise = (async () => {
      try {
        const token = await api.getCsrfToken()

        const response = await $fetch<
          ApiResponse<{ accessToken: string }>
        >(`${config.public.apiBase}/superadmin/auth/refresh`, {
          method: 'POST',
          headers: { 'X-CSRF-Token': token },
          credentials: 'include',
        })

        if (!response.data?.accessToken) {
          throw new Error('Unable to refresh super admin access token')
        }

        accessToken.value = response.data.accessToken
        return response.data.accessToken
      } catch {
        accessToken.value = null
        return null
      } finally {
        refreshPromise = null
      }
    })()

    return refreshPromise
  }

  async function request<T>(
    endpoint: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<T>> {
    const {
      method = 'GET',
      body,
      query,
      requiresCsrf = false,
      requiresAuth = false,
      retryOnUnauthorized = true,
    } = options

    const originalAccessToken = accessToken.value
    const headers: Record<string, string> = {}

    if (requiresAuth && originalAccessToken) {
      headers.Authorization = `Bearer ${originalAccessToken}`
    }

    if (requiresCsrf) {
      headers['X-CSRF-Token'] = await api.getCsrfToken()
    }

    try {
      return await $fetch<ApiResponse<T>>(
        `${config.public.apiBase}${endpoint}`,
        {
          method,
          body,
          query,
          headers,
          credentials: 'include',
        },
      )
    } catch (error: unknown) {
      const requestError = error as {
        response?: {
          status?: number
          _data?: { message?: string }
        }
        data?: { message?: string }
      }

      const status = requestError.response?.status
      const errorMessage =
        requestError.data?.message ??
        requestError.response?._data?.message

      // Retry once with a fresh CSRF token if the cookie expired.
      if (
        status === 403 &&
        requiresCsrf &&
        errorMessage === 'Invalid CSRF token'
      ) {
        api.clearCsrfToken()
        const freshToken = await api.getCsrfToken(true)

        return $fetch<ApiResponse<T>>(
          `${config.public.apiBase}${endpoint}`,
          {
            method,
            body,
            query,
            headers: { ...headers, 'X-CSRF-Token': freshToken },
            credentials: 'include',
          },
        )
      }

      if (
        status !== 401 ||
        !requiresAuth ||
        !retryOnUnauthorized
      ) {
        throw error
      }

      let newAccessToken: string | null = null
      const currentAccessToken = accessToken.value

      if (
        originalAccessToken &&
        currentAccessToken &&
        currentAccessToken !== originalAccessToken
      ) {
        newAccessToken = currentAccessToken
      } else {
        newAccessToken = await refreshAccessToken()
      }

      if (!newAccessToken) throw error

      return $fetch<ApiResponse<T>>(
        `${config.public.apiBase}${endpoint}`,
        {
          method,
          body,
          query,
          headers: {
            ...headers,
            Authorization: `Bearer ${newAccessToken}`,
          },
          credentials: 'include',
        },
      )
    }
  }

  return {
    accessToken,
    request,
    refreshAccessToken,
    getCsrfToken: api.getCsrfToken,
    clearCsrfToken: api.clearCsrfToken,
  }
}
