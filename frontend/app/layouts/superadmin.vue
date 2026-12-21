<script setup lang="ts">
import { computed } from 'vue'
import useSuperAdminAuthStore from '@stores/superadmin-auth.store'

const route = useRoute()
const authStore = useSuperAdminAuthStore()
const admin = computed(() => authStore.user.value)

const adminName = computed(() => {
  if (!admin.value) return 'Super Admin'
  return `${admin.value.firstName} ${admin.value.lastName}`
})

const adminInitials = computed(() => {
  if (!admin.value) return 'SA'
  return `${admin.value.firstName.charAt(0)}${admin.value.lastName.charAt(0)}`.toUpperCase()
})

const navigation = [
  { label: 'Overview', to: '/superadmin', icon: 'lucide:gauge' },
  { label: 'Subscription Plans', to: '/superadmin/plans', icon: 'lucide:credit-card' },
  { label: 'Businesses', to: '/superadmin/businesses', icon: 'lucide:building-complex' },
  { label: 'Registration Requests', to: '/superadmin/registration-requests', icon: 'lucide:user-check' },
  { label: 'Payment Integration', to: '/superadmin/payment-integration', icon: 'lucide:landmark' },
]

function isActive(to: string) {
  if (to === '/superadmin') return route.path === '/superadmin'
  return route.path === to || route.path.startsWith(`${to}/`)
}

async function handleLogout() {
  if (authStore.isLoading.value) return
  await authStore.logout()
}
</script>

<template>
  <div class="admin-shell">
    <aside class="admin-sidebar">
      <NuxtLink to="/superadmin" class="admin-brand">
        <span class="admin-brand-mark">B</span>
        <div>
          <strong>BizzFlow</strong>
          <span>Super Admin Console</span>
        </div>
      </NuxtLink>

      <div class="admin-scope">
        <span class="admin-scope-dot" />
        Platform administration
      </div>

      <nav class="admin-navigation" aria-label="Super admin navigation">
        <NuxtLink
          v-for="item in navigation"
          :key="item.to"
          :to="item.to"
          class="admin-nav-item"
          :class="{ active: isActive(item.to) }"
        >
          <Icon :name="item.icon" />
          {{ item.label }}
        </NuxtLink>
      </nav>

      <div class="admin-privacy">
        <Icon name="lucide:shield-check" />
        <div>
          <strong>Business data is private</strong>
          <p>
            You manage plans and access only. Sales, products, customers and
            inventory stay with each business.
          </p>
        </div>
      </div>

      <p
        v-if="authStore.logoutError.value"
        class="admin-logout-error"
        role="alert"
      >
        {{ authStore.logoutError.value }}
      </p>

      <div class="admin-account">
        <span class="admin-avatar">{{ adminInitials }}</span>

        <div class="admin-account-copy">
          <strong>{{ adminName }}</strong>
          <span>{{ admin?.email }}</span>
        </div>

        <button
          type="button"
          class="admin-logout"
          :disabled="authStore.isLoading.value"
          aria-label="Sign out of Super Admin"
          title="Sign out"
          @click="handleLogout"
        >
          <Icon name="lucide:log-out" />
        </button>
      </div>
    </aside>

    <main class="admin-main">
      <slot />
    </main>
  </div>
</template>

<style scoped lang="scss">
.admin-shell {
  min-height: 100vh;
  background: #f4f7fb;
}

.admin-sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: 252px;
  padding: 22px 16px 16px;
  background: #102241;
  color: #dce6f5;
}

.admin-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 6px;
  color: #fff;
  text-decoration: none;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    font-size: 17px;
    font-weight: 750;
    letter-spacing: -0.2px;
  }

  span:not(.admin-brand-mark) {
    color: #8fa5c6;
    font-size: 9px;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
}

.admin-brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 10px;
  background: linear-gradient(145deg, #4e7be8, #2b4c9a);
  color: #fff;
  font-size: 18px;
  font-weight: 800;
  box-shadow: 0 4px 14px rgb(36 84 170 / 35%);
}

.admin-scope {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 24px 6px 12px;
  color: #88a2c5;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.admin-scope-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #57c89c;
  box-shadow: 0 0 0 3px rgb(87 200 156 / 15%);
}

.admin-navigation {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.admin-nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 11px;
  border-radius: 8px;
  color: #b6c6dd;
  font-size: 12px;
  font-weight: 650;
  text-decoration: none;
  transition:
    background 0.16s ease,
    color 0.16s ease;

  > .iconify {
    font-size: 17px;
  }

  &:hover {
    background: rgb(255 255 255 / 7%);
    color: #fff;
  }

  &.active {
    background: rgb(76 122 228 / 24%);
    color: #fff;
    box-shadow: inset 3px 0 0 #6d97f5;
  }
}

.admin-privacy {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: auto;
  padding: 12px 11px;
  border: 1px solid rgb(139 174 231 / 15%);
  border-radius: 10px;
  background: rgb(255 255 255 / 4%);

  > .iconify {
    flex: none;
    margin-top: 1px;
    color: #74c9ac;
    font-size: 16px;
  }

  strong {
    display: block;
    color: #e8f0fc;
    font-size: 10px;
    font-weight: 700;
  }

  p {
    margin: 4px 0 0;
    color: #8fa5c6;
    font-size: 9px;
    line-height: 1.55;
  }
}

.admin-account {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding-top: 14px;
  border-top: 1px solid rgb(255 255 255 / 10%);
}

.admin-logout-error {
  margin: 0 0 10px;
  color: #fecaca;
  font-size: 11px;
  line-height: 1.45;
}

.admin-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #284b8a;
  color: #fff;
  font-size: 10px;
  font-weight: 750;
}

.admin-account-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;

  strong {
    overflow: hidden;
    color: #e6eefb;
    font-size: 10px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    overflow: hidden;
    color: #849bbd;
    font-size: 9px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.admin-logout {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #8ba7cc;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: rgb(255 255 255 / 10%);
    color: #fff;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
}

.admin-main {
  min-height: 100vh;
  margin-left: 252px;
  padding: 30px 34px 40px;
}

@media (max-width: 900px) {
  .admin-sidebar {
    position: static;
    width: 100%;
    min-height: 0;
    padding: 18px 16px 14px;
  }

  .admin-navigation {
    flex-direction: row;
    flex-wrap: wrap;
    margin-top: 14px;
  }

  .admin-privacy {
    display: none;
  }

  .admin-account {
    margin-top: 12px;
  }

  .admin-main {
    margin-left: 0;
    padding: 22px 16px 30px;
  }
}
</style>
