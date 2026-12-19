<script setup lang="ts">
import { computed } from 'vue'
import usePermissions from '@composables/usePermissions'
import useAuthStore from '@stores/auth.store'

const route = useRoute()
const authStore = useAuthStore()
const { can } = usePermissions()

const {
  toggleSidebar,
  toggleMobileSidebar,
} = useSidebar()

const exactPageMeta: Record<string, { title: string; eyebrow: string }> = {
  '/': { title: 'Dashboard', eyebrow: 'Store overview' },
  '/products': { title: 'Products', eyebrow: 'Catalogue' },
  '/categories': { title: 'Categories', eyebrow: 'Catalogue' },
  '/inventory': { title: 'Inventory', eyebrow: 'Stock control' },
  '/sales': { title: 'Sales', eyebrow: 'Front counter' },
  '/sales/new': { title: 'New sale', eyebrow: 'Front counter' },
  '/purchases': { title: 'Purchases', eyebrow: 'Procurement' },
  '/purchases/new': { title: 'New purchase', eyebrow: 'Procurement' },
  '/customers': { title: 'Customers', eyebrow: 'Relationships' },
  '/reports': { title: 'Reports', eyebrow: 'Business insights' },
  '/subscription': { title: 'Subscription', eyebrow: 'Billing & plan' },
  '/settings': { title: 'Settings', eyebrow: 'Workspace' },
}

const settingsTitles: Record<string, string> = {
  users: 'User account',
  staff: 'Staff',
  'access-requests': 'Staff access requests',
  business: 'Business account',
  'payment-integration': 'Payment integration',
  units: 'Units setup',
  currency: 'Currency',
  roles: 'Roles & permissions',
  permissions: 'Permissions',
}

function resolvePageMeta(path: string) {
  if (exactPageMeta[path]) return exactPageMeta[path]

  if (path.startsWith('/products/')) {
    return { title: 'Product details', eyebrow: 'Catalogue' }
  }

  if (path.startsWith('/sales/')) {
    return { title: 'Sale details', eyebrow: 'Front counter' }
  }

  if (path.startsWith('/purchases/')) {
    return { title: 'Purchase details', eyebrow: 'Procurement' }
  }

  if (path.startsWith('/settings/')) {
    const section = path.split('/')[2] || ''
    return {
      title: settingsTitles[section] || 'Settings',
      eyebrow: 'Workspace settings',
    }
  }

  return { title: 'BizzFlow', eyebrow: 'Retail workspace' }
}

const pageMeta = computed(() => resolvePageMeta(route.path))

const businessName = computed(
  () => authStore.user.value?.business?.name || 'Your workspace',
)

const subscriptionActive = computed(
  () => authStore.user.value?.subscription?.status === 'active',
)

const planName = computed(
  () => authStore.user.value?.subscription?.planName || 'No active plan',
)

const showNewSale = computed(
  () => can('sales.create') && route.path !== '/sales/new',
)
</script>

<template>
  <header class="app-header">
    <div class="header-left">
      <button
        type="button"
        class="sidebar-toggle desktop-toggle"
        aria-label="Toggle sidebar"
        @click="toggleSidebar"
      >
        <Icon name="lucide:panel-left" />
      </button>

      <button
        type="button"
        class="sidebar-toggle mobile-toggle"
        aria-label="Open navigation"
        @click="toggleMobileSidebar"
      >
        <Icon name="lucide:menu" />
      </button>

      <div class="page-heading">
        <span class="header-eyebrow">{{ pageMeta.eyebrow }}</span>
        <h1>{{ pageMeta.title }}</h1>
      </div>
    </div>

    <div class="header-right">
      <div class="workspace-pill">
        <span class="workspace-icon">
          <Icon name="lucide:store" />
        </span>

        <span class="workspace-copy">
          <small>{{ subscriptionActive ? planName : 'No active plan' }}</small>
          <strong>{{ businessName }}</strong>
        </span>
      </div>

      <NuxtLink
        v-if="showNewSale"
        to="/sales/new"
        class="new-sale-button"
        aria-label="Start a new sale"
      >
        <Icon name="lucide:plus" />
        <span>New sale</span>
      </NuxtLink>

      <LayoutAppUserMenu />
    </div>
  </header>
</template>

<style lang="scss" scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 40;
  width: 100%;
  height: 84px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 0 30px;
  border-bottom: 1px solid rgb(223 231 242 / 90%);
  background: rgb(245 248 253 / 83%);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
}

.header-left,
.header-right {
  display: flex;
  align-items: center;
  min-width: 0;
}

.header-left {
  gap: 15px;
}

.header-right {
  gap: 9px;
  flex-shrink: 0;
}

.sidebar-toggle {
  display: grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: #3f5068;
  font-size: 20px;
  cursor: pointer;

  &:hover {
    border-color: #dce5f1;
    background: #fff;
    color: #2f5bff;
  }
}

.mobile-toggle {
  display: none;
}

.page-heading {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;

  h1 {
    margin: 0;
    overflow: hidden;
    color: #0d1b2e;
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 800;
    letter-spacing: -0.035em;
    line-height: 1.15;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.header-eyebrow {
  color: #7d8da3;
  font-size: 8px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.workspace-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 245px;
  height: 46px;
  padding: 4px 12px 4px 6px;
  border: 1px solid #dce6f3;
  border-radius: 14px;
  background: rgb(255 255 255 / 76%);
}

.workspace-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: #edf2ff;
  color: #2f5bff;
  font-size: 16px;
}

.workspace-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;

  small,
  strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: #8998ad;
    font-size: 7px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  strong {
    color: #21324a;
    font-size: 10px;
    font-weight: 750;
  }
}

.new-sale-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 42px;
  padding: 0 14px;
  border: 1px solid #2f5bff;
  border-radius: 13px;
  background: linear-gradient(180deg, #3b67ff 0%, #2f5bff 100%);
  box-shadow: 0 14px 24px -16px rgb(47 91 255 / 80%);
  color: #fff;
  font-size: 11px;
  font-weight: 750;
  white-space: nowrap;
  transition: transform 0.16s ease, filter 0.16s ease;

  &:hover {
    filter: brightness(1.06);
    transform: translateY(-1px);
  }
}

@media (max-width: 980px) {
  .workspace-copy {
    display: none;
  }

  .workspace-pill {
    padding: 0;
    border-color: transparent;
    background: transparent;
  }
}

@media (max-width: 768px) {
  .app-header {
    height: 70px;
    padding: 0 14px;
    gap: 8px;
  }

  .header-left {
    gap: 8px;
  }

  .desktop-toggle {
    display: none;
  }

  .mobile-toggle {
    display: grid;
  }

  .page-heading h1 {
    font-size: 16px;
  }

  .workspace-pill {
    display: none;
  }

  .new-sale-button {
    width: 40px;
    height: 40px;
    padding: 0;

    span {
      display: none;
    }
  }

  .header-right {
    gap: 6px;
  }
}
</style>
