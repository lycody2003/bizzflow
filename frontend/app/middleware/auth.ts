import useAuthStore from '../stores/auth.store'

const routeRules: Array<{
  test: (path: string) => boolean
  permission: string
}> = [
  { test: path => path === '/', permission: 'dashboard.view' },
  { test: path => path.startsWith('/products'), permission: 'products.view' },
  { test: path => path.startsWith('/categories'), permission: 'categories.view' },
  { test: path => path.startsWith('/inventory'), permission: 'inventory.view' },
  { test: path => /^\/sales\/new\/?$/.test(path), permission: 'sales.create' },
  { test: path => path.startsWith('/sales'), permission: 'sales.view' },
  { test: path => /^\/purchases\/new\/?$/.test(path), permission: 'purchases.create' },
  { test: path => path.startsWith('/purchases/edit/'), permission: 'purchases.update' },
  { test: path => path.startsWith('/purchases'), permission: 'purchases.view' },
  { test: path => path.startsWith('/customers'), permission: 'customers.view' },
  { test: path => path.startsWith('/reports'), permission: 'reports.view' },
]

const fallbackRoutes: Array<{ path: string; permission: string }> = [
  { path: '/', permission: 'dashboard.view' },
  { path: '/sales', permission: 'sales.view' },
  { path: '/products', permission: 'products.view' },
  { path: '/categories', permission: 'categories.view' },
  { path: '/inventory', permission: 'inventory.view' },
  { path: '/purchases', permission: 'purchases.view' },
  { path: '/customers', permission: 'customers.view' },
  { path: '/reports', permission: 'reports.view' },
]

function hasPermission(
  authStore: ReturnType<typeof useAuthStore>,
  permission: string,
): boolean {
  return authStore.user.value?.permissions?.includes(permission) ?? false
}

function firstAccessibleRoute(
  authStore: ReturnType<typeof useAuthStore>,
): string {
  return (
    fallbackRoutes.find(route => hasPermission(authStore, route.permission))
      ?.path ?? '/access-denied'
  )
}

export default defineNuxtRouteMiddleware(async to => {
  if (import.meta.server) return

  const authStore = useAuthStore()

  await authStore.initialize()

  if (!authStore.isAuthenticated.value) {
    return navigateTo('/auth/login')
  }

  const subscriptionActive =
    authStore.user.value?.subscription?.status === 'active'

  if (!subscriptionActive) {
    if (authStore.user.value?.isOwner) {
      if (to.path === '/subscription') return
      return navigateTo('/subscription')
    }

    if (to.path === '/access-denied') return
    return navigateTo('/access-denied')
  }

  if (to.path === '/access-denied') return

  if (to.path.startsWith('/settings') || to.path === '/subscription') {
    if (authStore.user.value?.isOwner) return
    return navigateTo(firstAccessibleRoute(authStore))
  }

  const rule = routeRules.find(rule => rule.test(to.path))

  if (rule && !hasPermission(authStore, rule.permission)) {
    return navigateTo(firstAccessibleRoute(authStore))
  }
})
