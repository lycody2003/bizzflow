import useSuperAdminAuthStore from '@stores/superadmin-auth.store'

export default defineNuxtRouteMiddleware(async () => {
  if (import.meta.server) return

  const store = useSuperAdminAuthStore()

  await store.initialize()

  if (!store.isAuthenticated.value) {
    return navigateTo('/superadmin/login')
  }
})
