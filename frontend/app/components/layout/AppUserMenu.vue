<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import useAuthStore from '../../stores/auth.store'
import usePermissions from '@composables/usePermissions'

const authStore = useAuthStore()
const { isOwner, hasActiveSubscription } = usePermissions()

const isOpen = ref(false)
const menuRef = ref<HTMLElement | null>(null)

const userName = computed(() => {
  const user = authStore.user.value

  if (!user) return 'User'

  return `${user.firstName} ${user.lastName}`
})

const userInitial = computed(() => {
  return userName.value.charAt(0).toUpperCase()
})

const userEmail = computed(() => {
  return authStore.user.value?.email || ''
})

const businessName = computed(() => {
  return authStore.user.value?.business?.name || 'Your workspace'
})

const planName = computed(() => {
  return authStore.user.value?.subscription?.planName || 'No active plan'
})

const planStatus = computed(() => {
  return authStore.user.value?.subscription?.status || 'none'
})

const closeMenu = (): void => {
  isOpen.value = false
}

const toggleMenu = (): void => {
  isOpen.value = !isOpen.value
}

const handleOutsideClick = (event: MouseEvent): void => {
  if (!menuRef.value?.contains(event.target as Node)) {
    closeMenu()
  }
}

const handleEscapeKey = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') {
    closeMenu()
  }
}

const handleLogout = async (): Promise<void> => {
  if (authStore.isLoading.value) return

  if (await authStore.logout()) {
    closeMenu()
  }
}

const userAvatar = computed(() => {
  return authStore.user.value?.avatarUrl || null
})

const profileRole = computed(() => {
  if (isOwner.value) return 'Owner'
  return authStore.user.value?.role?.name || 'Staff'
})

onMounted(() => {
  document.addEventListener('click', handleOutsideClick)
  document.addEventListener('keydown', handleEscapeKey)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleOutsideClick)
  document.removeEventListener('keydown', handleEscapeKey)
})
</script>

<template>
  <div ref="menuRef" class="user-menu">
    <button
      type="button"
      class="profile-button"
      :aria-expanded="isOpen"
      aria-haspopup="true"
      aria-label="Open user menu"
      @click="toggleMenu"
    >
      <span class="profile-avatar">
        <img
          v-if="userAvatar"
          :src="userAvatar"
          :alt="`${userName} avatar`"
          class="profile-avatar-image"
        >
        <span v-else>{{ userInitial }}</span>
      </span>

      <span class="profile-info">
        <span class="profile-name">{{ userName }}</span>
        <span class="profile-role">{{ profileRole }}</span>
      </span>

      <Icon name="lucide:chevron-down" class="profile-chevron" />
    </button>

    <Transition name="dropdown">
      <div v-if="isOpen" class="dropdown-menu">
        <div class="dropdown-user">
          <span class="profile-avatar">
            <img
              v-if="userAvatar"
              :src="userAvatar"
              :alt="`${userName} avatar`"
              class="profile-avatar-image"
            >
            <span v-else>{{ userInitial }}</span>
          </span>

          <div class="dropdown-user-info">
            <strong>{{ userName }}</strong>
            <span>{{ userEmail }}</span>
          </div>
        </div>

        <div class="dropdown-workspace">
          <span class="dropdown-workspace-icon">
            <Icon name="lucide:store" />
          </span>

          <div class="dropdown-workspace-copy">
            <small>Workspace</small>
            <strong>{{ businessName }}</strong>
          </div>

          <span class="dropdown-plan" :class="`plan-${planStatus}`">
            {{ planName }}
          </span>
        </div>

        <div class="dropdown-divider" />

        <NuxtLink
          v-if="isOwner && hasActiveSubscription"
          to="/settings/users"
          class="dropdown-item"
          @click="closeMenu"
        >
          <Icon name="lucide:sliders-horizontal" />
          Workspace settings
        </NuxtLink>

        <NuxtLink
          v-if="isOwner"
          to="/subscription"
          class="dropdown-item"
          @click="closeMenu"
        >
          <Icon name="lucide:badge-dollar-sign" />
          Subscription &amp; billing
        </NuxtLink>

        <div class="dropdown-divider" />

        <button
          type="button"
          class="dropdown-item logout-item"
          :disabled="authStore.isLoading.value"
          @click="handleLogout"
        >
          <Icon name="lucide:log-out" />
          {{ authStore.isLoading.value ? 'Signing out...' : 'Sign out' }}
        </button>
        <p
          v-if="authStore.logoutError.value"
          class="logout-error"
          role="alert"
        >
          {{ authStore.logoutError.value }}
        </p>
      </div>
    </Transition>
  </div>
</template>

<style lang="scss" scoped>
.user-menu {
  position: relative;
}

.profile-button {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 46px;
  padding: 4px 9px 4px 5px;
  border: 1px solid #dce6f3;
  border-radius: 15px;
  background: rgb(255 255 255 / 82%);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.16s ease, background 0.16s ease;

  &:hover {
    border-color: #b9caf5;
    background: #fff;
  }
}

.profile-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  overflow: hidden;
  border-radius: 50%;
  background: linear-gradient(135deg, #4169ff, #1c43d6);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
}

.profile-avatar-image {
  width: 100%;
  height: 100%;
  display: block;
  border-radius: 50%;
  object-fit: cover;
}

.profile-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  text-align: left;

  .profile-name {
    max-width: 132px;
    overflow: hidden;
    color: #21324a;
    font-size: 11.5px;
    font-weight: 750;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .profile-role {
    color: #7f8fa5;
    font-size: 9px;
    font-weight: 650;
  }
}

.profile-chevron {
  color: #8697ae;
  font-size: 14px;
}

.dropdown-menu {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 100;
  width: 292px;
  padding: 9px;
  border: 1px solid #dce6f3;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 28px 60px -22px rgb(15 32 60 / 36%);
}

.dropdown-user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 7px 9px;
}

.dropdown-user-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  strong,
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    color: #17283e;
    font-size: 12.5px;
    font-weight: 750;
  }

  span {
    color: #8392a7;
    font-size: 10px;
  }
}

.dropdown-workspace {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px;
  border: 1px solid #e2eaf5;
  border-radius: 12px;
  background: #f7f9fd;
}

.dropdown-workspace-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 29px;
  height: 29px;
  border-radius: 9px;
  background: #eaf0ff;
  color: #2f5bff;
  font-size: 14px;
}

.dropdown-workspace-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;

  small {
    color: #8d9caf;
    font-size: 7px;
    font-weight: 800;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }

  strong {
    overflow: hidden;
    color: #2c3e55;
    font-size: 10px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.dropdown-plan {
  max-width: 83px;
  margin-left: auto;
  overflow: hidden;
  padding: 4px 7px;
  border-radius: 999px;
  background: #eef2f7;
  color: #6d7d92;
  font-size: 8px;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.plan-active {
    background: #eaf9d8;
    color: #3e6b16;
  }
}

.dropdown-divider {
  height: 1px;
  margin: 7px 4px;
  background: #edf1f6;
}

.dropdown-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 39px;
  padding: 0 9px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #3e506a;
  font-size: 11.5px;
  font-weight: 650;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;

  > .iconify {
    flex: none;
    color: #6d7e96;
    font-size: 16px;
  }

  &:hover {
    background: #f2f6fd;
    color: #2f5bff;

    > .iconify {
      color: #2f5bff;
    }
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.logout-item {
  color: #b42318;

  > .iconify {
    color: #b42318;
  }

  &:hover {
    background: #fef3f2;
    color: #b42318;

    > .iconify {
      color: #b42318;
    }
  }
}

.logout-error {
  margin: 6px 10px 4px;
  color: #b42318;
  font-size: 11px;
  line-height: 1.4;
}

.dropdown-enter-active,
.dropdown-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

@media (max-width: 768px) {
  .profile-button {
    height: 40px;
    padding: 3px;
    border-color: transparent;
    background: transparent;
  }

  .profile-info,
  .profile-chevron {
    display: none;
  }

  .profile-avatar {
    width: 34px;
    height: 34px;
  }

  .dropdown-menu {
    width: min(292px, calc(100vw - 24px));
  }
}
</style>
