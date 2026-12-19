<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import useAuthStore from '@stores/auth.store'
import usePermissions from '@composables/usePermissions'

const authStore = useAuthStore()
const { isOwner, hasActiveSubscription, can } = usePermissions()

const user = computed(() => authStore.user.value)

const fullName = computed(() => {
  if (!user.value) return 'Unknown User'

  return `${user.value.firstName} ${user.value.lastName}`
})

const roleLabel = computed(() => {
  if (isOwner.value) return 'Owner'
  return user.value?.role?.name || 'Staff'
})

const planName = computed(
  () => user.value?.subscription?.planName || 'No active plan',
)

const planTone = computed(() => {
  const status = user.value?.subscription?.status
  if (status === 'active') return 'is-active'
  if (status === 'expired' || status === 'inactive') return 'is-warning'
  return 'is-muted'
})

const route = useRoute()

const {
  isCollapsed,
  isMobileOpen,
  toggleSidebar,
  closeMobileSidebar,
} = useSidebar()

const showLabels = computed(() => !isCollapsed.value || isMobileOpen.value)

interface NavigationItem {
  label: string
  path: string
  icon: string
  permission?: string
  ownerOnly?: boolean
}

interface NavigationGroup {
  label: string
  items: NavigationItem[]
}

const navigationGroups: Array<NavigationGroup> = [
  {
    label: 'Overview',
    items: [
      {
        label: 'Dashboard',
        path: '/',
        icon: 'layout-dashboard',
        permission: 'dashboard.view',
      },
    ],
  },
  {
    label: 'Front counter',
    items: [
      {
        label: 'Sales / POS',
        path: '/sales',
        icon: 'shopping-cart',
        permission: 'sales.view',
      },
      {
        label: 'Customers',
        path: '/customers',
        icon: 'users',
        permission: 'customers.view',
      },
    ],
  },
  {
    label: 'Stockroom',
    items: [
      {
        label: 'Products',
        path: '/products',
        icon: 'package',
        permission: 'products.view',
      },
      {
        label: 'Inventory',
        path: '/inventory',
        icon: 'warehouse',
        permission: 'inventory.view',
      },
      {
        label: 'Categories',
        path: '/categories',
        icon: 'tags',
        permission: 'categories.view',
      },
      {
        label: 'Purchases',
        path: '/purchases',
        icon: 'shopping-bag',
        permission: 'purchases.view',
      },
    ],
  },
  {
    label: 'Insights',
    items: [
      {
        label: 'Reports',
        path: '/reports',
        icon: 'chart-no-axes-combined',
        permission: 'reports.view',
      },
    ],
  },
  {
    label: 'Account',
    items: [
      {
        label: 'Subscription',
        path: '/subscription',
        icon: 'badge-dollar-sign',
        ownerOnly: true,
      },
    ],
  },
]

const visibleNavigationGroups = computed(() =>
  navigationGroups
    .map(group => ({
      ...group,
      items: group.items.filter(item =>
        item.ownerOnly ? isOwner.value : can(item.permission ?? ''),
      ),
    }))
    .filter(group => group.items.length > 0),
)

const settingsChildren: NavigationItem[] = [
  { label: 'User Account', path: '/settings/users', icon: 'users' },
  { label: 'Staff', path: '/settings/staff', icon: 'user-round-cog' },
  { label: 'Access Requests', path: '/settings/access-requests', icon: 'user-check' },
  { label: 'Business Account', path: '/settings/business', icon: 'building' },
  { label: 'Payment Integration', path: '/settings/payment-integration', icon: 'credit-card' },
  { label: 'Units Setup', path: '/settings/units', icon: 'ruler' },
  { label: 'Currency', path: '/settings/currency', icon: 'coins' },
  { label: 'Roles', path: '/settings/roles', icon: 'shield-check' },
]

const isSettingsRoute = computed(() => route.path.startsWith('/settings'))

const isSettingsExpanded = ref(isSettingsRoute.value)

watch(isSettingsRoute, (active) => {
  if (active) {
    isSettingsExpanded.value = true
  }
})

const toggleSettings = () => {
  if (!showLabels.value) return
  isSettingsExpanded.value = !isSettingsExpanded.value
}

const isActive = (path: string) => {
  if (path === '/') {
    return route.path === '/'
  }

  return route.path === path || route.path.startsWith(`${path}/`)
}

const sidebarClasses = computed(() => ({
  'is-collapsed': isCollapsed.value,
  'is-mobile-open': isMobileOpen.value,
}))

const handleNavigation = () => {
  closeMobileSidebar()
}

const handleToggle = () => {
  if (window.innerWidth <= 768) {
    closeMobileSidebar()
    return
  }

  toggleSidebar()
}
</script>

<template>
  <aside class="app-sidebar" :class="sidebarClasses">
    <div class="sidebar-header">
      <NuxtLink to="/" class="brand" @click="handleNavigation">
        <img src="/bizzflow-icon.png" alt="BizzFlow Logo" class="brand-icon">

        <span v-if="showLabels" class="brand-copy">
          <span class="brand-name">BizzFlow</span>
          <span class="brand-tag">Retail OS</span>
        </span>
      </NuxtLink>

      <button
        type="button"
        class="collapse-button"
        aria-label="Toggle sidebar"
        @click="handleToggle"
      >
        <Icon :name="isCollapsed ? 'lucide:chevrons-right' : 'lucide:chevrons-left'" />
      </button>
    </div>

    <div class="sidebar-content">
      <NuxtLink
        v-if="can('sales.create')"
        to="/sales/new"
        class="sidebar-sale-cta"
        title="Start a new sale"
        @click="handleNavigation"
      >
        <span class="sidebar-sale-icon">
          <Icon name="lucide:scan-barcode" />
        </span>

        <span v-if="showLabels" class="sidebar-sale-copy">
          <small>Point of sale</small>
          <strong>Start a new sale</strong>
        </span>

        <Icon
          v-if="showLabels"
          name="lucide:arrow-up-right"
          class="sidebar-sale-arrow"
        />
      </NuxtLink>

      <div class="navigation-section">
        <nav class="navigation-list" aria-label="Workspace navigation">
          <div
            v-for="group in visibleNavigationGroups"
            :key="group.label"
            class="navigation-group"
          >
            <p v-if="showLabels" class="section-label">
              {{ group.label }}
            </p>

            <NuxtLink
              v-for="item in group.items"
              :key="item.path"
              :to="item.path"
              class="navigation-item"
              :class="{ active: isActive(item.path) }"
              :title="!showLabels ? item.label : undefined"
              :aria-label="item.label"
              @click="handleNavigation"
            >
              <Icon :name="`lucide:${item.icon}`" class="navigation-icon" />
              <span v-if="showLabels" class="navigation-label">
                {{ item.label }}
              </span>
            </NuxtLink>
          </div>
        </nav>
      </div>

      <div
        v-if="isOwner && hasActiveSubscription"
        class="sidebar-settings"
      >
        <div class="sidebar-divider" />

        <button
          type="button"
          class="navigation-item settings-toggle"
          :class="{ active: isSettingsRoute }"
          :title="!showLabels ? 'Settings' : undefined"
          :aria-expanded="isSettingsExpanded"
          aria-controls="settings-submenu"
          @click="toggleSettings"
        >
          <Icon name="lucide:settings" class="navigation-icon" />

          <span v-if="showLabels" class="navigation-label">
            Settings
          </span>

          <Icon
            v-if="showLabels"
            :name="isSettingsExpanded ? 'lucide:chevron-down' : 'lucide:chevron-right'"
            class="submenu-chevron"
          />
        </button>

        <div
          v-if="isSettingsExpanded && showLabels"
          id="settings-submenu"
          class="settings-submenu"
        >
          <NuxtLink
            v-for="item in settingsChildren"
            :key="item.path"
            :to="item.path"
            class="navigation-item submenu-item"
            :class="{ active: isActive(item.path) }"
            @click="handleNavigation"
          >
            <Icon :name="`lucide:${item.icon}`" class="navigation-icon" />
            <span class="navigation-label">{{ item.label }}</span>
          </NuxtLink>
        </div>
      </div>
    </div>

    <div class="sidebar-bottom">
      <div
        v-if="showLabels"
        class="sidebar-plan"
        :class="planTone"
      >
        <div class="sidebar-plan-copy">
          <span>Current plan</span>
          <strong>{{ planName }}</strong>
        </div>
        <span class="sidebar-plan-dot" />
      </div>

      <div class="sidebar-user">
        <div class="sidebar-user-avatar">
          <img v-if="user?.avatarUrl" :src="user.avatarUrl" alt="User avatar">

          <Icon v-else name="lucide:user-round" size="20" />
        </div>

        <div v-if="showLabels" class="sidebar-user-info">
          <strong>{{ fullName }}</strong>
          <span>{{ roleLabel }} · {{ user?.email || 'Account unavailable' }}</span>
        </div>
      </div>
    </div>
  </aside>
</template>

<style lang="scss" scoped>
.app-sidebar {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 100;
  width: 276px;
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: #cddcf0;
  background:
    radial-gradient(circle at 8% -6%, rgb(47 91 255 / 38%), transparent 27%),
    radial-gradient(circle at 108% 96%, rgb(199 243 107 / 6%), transparent 28%),
    linear-gradient(180deg, #0a172a 0%, #0b1a30 100%);
  border-right: 1px solid rgb(255 255 255 / 7%);
  transition: width 0.25s ease, transform 0.25s ease;
}

.sidebar-header {
  position: relative;
  height: 84px;
  min-height: 84px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 18px;
  border-bottom: 1px solid rgb(255 255 255 / 8%);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: #fff;
  text-decoration: none;
}

.brand-icon {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 13px;
  object-fit: contain;
  box-shadow: 0 10px 22px -13px rgb(0 0 0 / 70%);
}

.brand-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.brand-name {
  color: #fff;
  font-family: var(--font-display);
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.04em;
  line-height: 1;
  white-space: nowrap;
}

.brand-tag {
  color: #c7f36b;
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.17em;
  text-transform: uppercase;
}

.collapse-button {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border: 1px solid rgb(255 255 255 / 10%);
  border-radius: 9px;
  background: rgb(255 255 255 / 5%);
  color: #b5c6dd;
  font-size: 16px;
  cursor: pointer;

  &:hover {
    background: rgb(255 255 255 / 11%);
    color: #fff;
  }
}

.sidebar-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 10px 10px;
  scrollbar-width: thin;
  scrollbar-color: rgb(255 255 255 / 16%) transparent;
}

.sidebar-sale-cta {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 56px;
  margin: 0 4px 19px;
  padding: 9px 10px;
  border: 1px solid rgb(128 159 255 / 28%);
  border-radius: 16px;
  background: linear-gradient(135deg, #2452f2 0%, #1736ac 100%);
  box-shadow: 0 18px 30px -20px rgb(0 0 0 / 65%);
  color: #fff;
  text-decoration: none;
  transition: transform 0.16s ease, filter 0.16s ease;

  &:hover {
    filter: brightness(1.08);
    transform: translateY(-1px);
  }
}

.sidebar-sale-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: #c7f36b;
  color: #18300d;
  font-size: 19px;
}

.sidebar-sale-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  small {
    color: rgb(255 255 255 / 64%);
    font-size: 8px;
    font-weight: 800;
    letter-spacing: 0.15em;
    text-transform: uppercase;
  }

  strong {
    color: #fff;
    font-size: 12px;
    font-weight: 750;
    white-space: nowrap;
  }
}

.sidebar-sale-arrow {
  margin-left: auto;
  flex: none;
  color: rgb(255 255 255 / 72%);
  font-size: 15px;
}

.navigation-section {
  min-height: 0;
  flex-shrink: 0;
}

.navigation-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.navigation-group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.section-label {
  margin: 0 11px 4px;
  color: rgb(169 189 219 / 58%);
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.navigation-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 41px;
  padding: 0 11px;
  border: 1px solid transparent;
  border-radius: 12px;
  color: #c4d4e9;
  font-size: 12px;
  font-weight: 600;
  text-decoration: none;
  transition: background 0.16s ease, color 0.16s ease,
    border-color 0.16s ease;

  &:hover {
    background: rgb(255 255 255 / 7%);
    color: #fff;
  }

  &.active {
    border-color: rgb(115 144 255 / 26%);
    background: linear-gradient(90deg, rgb(79 115 255 / 31%), rgb(79 115 255 / 11%));
    box-shadow: inset 3px 0 0 #8cabff;
    color: #fff;
    font-weight: 700;
  }
}

.navigation-icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  color: currentColor;
  stroke-width: 1.8;
}

.navigation-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-toggle {
  width: 100%;
  border: 0;
  background: transparent;
  text-align: left;
  font: inherit;
  cursor: pointer;
}

.submenu-chevron {
  width: 15px;
  height: 15px;
  margin-left: auto;
  flex-shrink: 0;
  color: #9eb3d2;
}

.sidebar-settings {
  margin-top: auto;
  padding-top: 7px;
  flex-shrink: 0;
}

.sidebar-divider {
  height: 1px;
  margin: 0 10px 12px;
  background: rgb(255 255 255 / 9%);
}

.settings-submenu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 3px 0 2px 19px;
  padding-left: 8px;
  border-left: 1px solid rgb(255 255 255 / 14%);
}

.navigation-item.submenu-item {
  min-height: 36px;
  padding: 0 9px;
  gap: 9px;
  font-size: 11px;
}

.navigation-item.submenu-item .navigation-icon {
  width: 16px;
  height: 16px;
}

.sidebar-bottom {
  flex-shrink: 0;
  padding: 10px 14px 14px;
  border-top: 1px solid rgb(255 255 255 / 8%);
}

.sidebar-plan {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding: 10px 11px;
  border: 1px solid rgb(255 255 255 / 9%);
  border-radius: 13px;
  background: rgb(255 255 255 / 5%);

  &.is-active .sidebar-plan-dot {
    background: #c7f36b;
    box-shadow: 0 0 0 4px rgb(199 243 107 / 12%);
  }

  &.is-warning .sidebar-plan-dot {
    background: #ffc857;
  }

  &.is-muted .sidebar-plan-dot {
    background: #8799b2;
  }
}

.sidebar-plan-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  span {
    color: #8fa7c9;
    font-size: 8px;
    font-weight: 750;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  strong {
    overflow: hidden;
    color: #f2f7ff;
    font-size: 11px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.sidebar-plan-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.sidebar-user {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  padding: 0 2px;
}

.sidebar-user-avatar {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid rgb(255 255 255 / 24%);
  border-radius: 50%;
  background: linear-gradient(135deg, #4169ff, #1c43d6);
  color: #fff;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.sidebar-user-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong,
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    color: #f7faff;
    font-size: 11.5px;
    font-weight: 700;
  }

  span {
    color: #90a5c3;
    font-size: 9px;
  }
}

@media (min-width: 769px) {
  .app-sidebar.is-collapsed {
    width: 84px;

    .sidebar-header {
      justify-content: center;
      padding: 0 10px;
    }

    .brand {
      justify-content: center;
    }

    .collapse-button {
      position: absolute;
      top: 50%;
      right: 3px;
      width: 22px;
      height: 22px;
      opacity: 0;
      transform: translateY(-50%);
    }

    .sidebar-header:hover .collapse-button,
    .collapse-button:focus-visible {
      opacity: 1;
    }

    .sidebar-content {
      padding-right: 8px;
      padding-left: 8px;
    }

    .sidebar-sale-cta {
      justify-content: center;
      width: 52px;
      min-height: 52px;
      margin-right: auto;
      margin-left: auto;
      padding: 0;
    }

    .sidebar-sale-icon {
      width: 34px;
      height: 34px;
    }

    .navigation-group + .navigation-group {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid rgb(255 255 255 / 8%);
    }

    .navigation-item {
      justify-content: center;
      padding: 0;
    }

    .settings-submenu {
      display: none;
    }

    .sidebar-bottom {
      padding-right: 10px;
      padding-left: 10px;
    }

    .sidebar-user {
      justify-content: center;
    }
  }
}

@media (max-width: 768px) {
  .app-sidebar {
    width: 276px;
    transform: translateX(-100%);
  }

  .app-sidebar.is-mobile-open {
    transform: translateX(0);
  }
}
</style>
