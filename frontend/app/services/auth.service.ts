
import type {
  ApiResponse,
  AuthResponse,
  AuthUser,
  LoginInput,
} from '../types/auth'
import type {
  RegistrationBusinessInfo,
  RegistrationOtpInput,
  RegistrationOtpResponse,
  RegistrationRequestItem,
} from '../types/registration'

export default function useAuthService() {
  const {
    accessToken,
    request,
    clearCsrfToken,
    refreshAccessToken,
  } = useApi()

  const login = async (
    input: LoginInput,
  ): Promise<ApiResponse<AuthResponse>> => {
    const response = await request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: input,
      requiresCsrf: true,
    })

    if (response.data?.accessToken) {
      accessToken.value = response.data.accessToken
    }

    return response
  }

  const refresh = async (): Promise<string | null> => {
    return refreshAccessToken()
  }

  const logout = async (): Promise<ApiResponse<unknown>> => {
    const response = await request<unknown>('/auth/logout', {
      method: 'POST',
      requiresCsrf: true,
      retryOnUnauthorized: false,
    })

    // Only clear local credentials after the server confirms that the
    // HttpOnly refresh cookie has been revoked.
    accessToken.value = null
    clearCsrfToken()
    return response
  }

  const getCurrentUser = async (): Promise<ApiResponse<AuthUser>> => {
    return request<AuthUser>('/auth/me', {
      method: 'GET',
      requiresAuth: true,
    })
  }

  const requestRegistrationOtp = async (
    input: RegistrationOtpInput,
  ): Promise<ApiResponse<RegistrationOtpResponse>> => {
    return request<RegistrationOtpResponse>('/auth/register/request-otp', {
      method: 'POST',
      body: input,
      requiresCsrf: true,
    })
  }

  const verifyRegistrationOtp = async (input: {
    email: string
    otp: string
  }): Promise<ApiResponse<RegistrationRequestItem>> => {
    return request<RegistrationRequestItem>('/auth/register/verify-otp', {
      method: 'POST',
      body: input,
      requiresCsrf: true,
    })
  }

  const getRegistrationBusinessInfo = async (
    businessId: string,
  ): Promise<ApiResponse<RegistrationBusinessInfo>> => {
    return request<RegistrationBusinessInfo>(
      `/auth/registration/business/${businessId}`,
      { method: 'GET' },
    )
  }

  return {
    accessToken,
    requestRegistrationOtp,
    verifyRegistrationOtp,
    getRegistrationBusinessInfo,
    login,
    refresh,
    logout,
    getCurrentUser,
  }
}
