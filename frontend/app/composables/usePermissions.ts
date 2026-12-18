import { computed } from 'vue'
import useAuthStore from '@stores/auth.store'

export default function usePermissions() {
  const authStore = useAuthStore()

  const isOwner = computed(() => authStore.user.value?.isOwner === true)
  const hasActiveSubscription = computed(
    () => authStore.user.value?.subscription?.status === 'active',
  )
  const permissions = computed(
    () => authStore.user.value?.permissions ?? [],
  )

  function can(permission: string): boolean {
    return permissions.value.includes(permission)
  }

  return {
    isOwner,
    hasActiveSubscription,
    permissions,
    can,
  }
}
