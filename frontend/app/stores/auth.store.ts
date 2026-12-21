
import type {
  AuthUser,
  LoginInput,
} from '../types/auth'

import useAuthService from '../services/auth.service'
import useBusiness from '../composables/useBusiness'

let initializationPromise: Promise<void> | null = null

export default function useAuthStore() {
  const authService = useAuthService()
  const { resetBusinessProfile } = useBusiness()

  const user = useState<AuthUser | null>(
    'auth-user',
    () => null,
  )

  const isAuthenticated = computed(() => !!user.value)

  const isLoading = useState<boolean>(
    'auth-loading',
    () => false,
  )

  const isInitialized = useState<boolean>(
    'auth-initialized',
    () => false,
  )

  const logoutError = useState<string | null>(
    'auth-logout-error',
    () => null,
  )

  const login = async (input: LoginInput): Promise<AuthUser> => {
    isLoading.value = true
    logoutError.value = null
    resetBusinessProfile()

    try {
      const response = await authService.login(input)

      if (!response.data) {
        throw new Error(response.message || 'Login failed')
      }

      const current = await authService.getCurrentUser()

      if (!current.data) {
        throw new Error(
          current.message || 'Unable to load your account access.',
        )
      }

      user.value = current.data
      isInitialized.value = true

      return current.data
    } catch (error) {
      authService.accessToken.value = null
      user.value = null
      resetBusinessProfile()
      throw error
    } finally {
      isLoading.value = false
    }
  }

  const fetchCurrentUser = async (): Promise<AuthUser | null> => {
    if (!authService.accessToken.value) {
      user.value = null
      resetBusinessProfile()
      return null
    }

    const response = await authService.getCurrentUser()

    if (!response.data) {
      authService.accessToken.value = null
      user.value = null
      resetBusinessProfile()
      return null
    }

    user.value = response.data

    return response.data
  }

  const initialize = (): Promise<void> => {
    if (import.meta.server || isInitialized.value) {
      return Promise.resolve()
    }

    if (initializationPromise) {
      return initializationPromise
    }

    initializationPromise = (async () => {
      isLoading.value = true

      try {
        const token = await authService.refresh()

        if (token) {
          await fetchCurrentUser()
        } else {
          user.value = null
        }
      } catch {
        authService.accessToken.value = null
        user.value = null
        resetBusinessProfile()
      } finally {
        isInitialized.value = true
        isLoading.value = false
        initializationPromise = null
      }
    })()

    return initializationPromise
  }

  const logout = async (): Promise<boolean> => {
    isLoading.value = true
    logoutError.value = null

    try {
      try {
        await authService.logout()
      } catch (error) {
        // Keep the authenticated UI state intact when the server did not
        // confirm logout. Otherwise a reload could silently sign the user
        // back in from the still-valid HttpOnly refresh cookie.
        logoutError.value =
          error instanceof Error && error.message
            ? error.message
            : 'Unable to sign out. Check your connection and try again.'
        return false
      }

      user.value = null
      authService.accessToken.value = null
      resetBusinessProfile()
      isInitialized.value = true
      await navigateTo('/auth/login')
      return true
    } finally {
      isLoading.value = false
    }
  }

  return {
    user,
    isAuthenticated,
    isLoading,
    isInitialized,
    logoutError,
    login,
    fetchCurrentUser,
    initialize,
    logout,
  }
}
