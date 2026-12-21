import type { SuperAdminUser } from '~/types/superadmin'
import useSuperAdminService from '~/services/superadmin/superadmin.service'

let initializationPromise: Promise<void> | null = null

export default function useSuperAdminAuthStore() {
  const service = useSuperAdminService()

  const user = useState<SuperAdminUser | null>(
    'superadmin-user',
    () => null,
  )

  const isLoading = useState<boolean>(
    'superadmin-loading',
    () => false,
  )

  const isInitialized = useState<boolean>(
    'superadmin-initialized',
    () => false,
  )

  const logoutError = useState<string | null>(
    'superadmin-logout-error',
    () => null,
  )

  const isAuthenticated = computed(() => !!user.value)

  async function login(email: string, password: string): Promise<SuperAdminUser> {
    isLoading.value = true
    logoutError.value = null

    try {
      const result = await service.login(email, password)
      user.value = result.user
      isInitialized.value = true
      return result.user
    } catch (error) {
      user.value = null
      throw error
    } finally {
      isLoading.value = false
    }
  }

  async function initialize(): Promise<void> {
    if (import.meta.server || isInitialized.value) return
    if (initializationPromise) return initializationPromise

    initializationPromise = (async () => {
      isLoading.value = true

      try {
        const token = await service.refresh()

        if (token) {
          user.value = await service.me()
        } else {
          user.value = null
        }
      } catch {
        user.value = null
      } finally {
        isInitialized.value = true
        isLoading.value = false
        initializationPromise = null
      }
    })()

    return initializationPromise
  }

  async function logout(): Promise<void> {
    isLoading.value = true
    logoutError.value = null

    try {
      await service.logout()
      user.value = null
      isInitialized.value = true
      await navigateTo('/superadmin/login')
    } catch (error) {
      logoutError.value =
        error instanceof Error && error.message
          ? error.message
          : 'Unable to sign out. Check your connection and try again.'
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
    initialize,
    logout,
  }
}
