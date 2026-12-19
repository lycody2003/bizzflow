
<script setup lang="ts">
const {
  isCollapsed,
  isMobileOpen,
  closeMobileSidebar,
} = useSidebar()
</script>

<template>
  <div class="app-layout">
    <LayoutAppSidebar />

    <div
      class="app-main"
      :class="{ 'sidebar-collapsed': isCollapsed }"
    >
      <LayoutAppHeader />

      <main class="app-content">
        <slot />
      </main>
    </div>

    <Transition name="overlay">
      <button
        v-if="isMobileOpen"
        type="button"
        class="mobile-overlay"
        aria-label="Close navigation"
        @click="closeMobileSidebar"
      />
    </Transition>
  </div>
</template>

<style lang="scss" scoped>
.app-layout {
  min-height: 100vh;
  color: #0d1b2e;
  background:
    radial-gradient(1100px 480px at 100% -10%, rgb(47 91 255 / 8%), transparent 62%),
    radial-gradient(700px 380px at 0% 100%, rgb(199 243 107 / 7%), transparent 55%),
    #f3f6fb;
  font-family: var(--font-display);
}

.app-main {
  min-height: 100vh;
  margin-left: 276px;
  transition: margin-left 0.25s ease;
}

.app-main.sidebar-collapsed {
  margin-left: 84px;
}

.app-content {
  min-height: calc(100vh - 84px);
  padding: 30px 30px 48px;
}

.mobile-overlay {
  display: none;
}

@media (max-width: 768px) {
  .app-main,
  .app-main.sidebar-collapsed {
    margin-left: 0;
  }

  .app-content {
    min-height: calc(100vh - 70px);
    padding: 20px 15px 34px;
  }

  .mobile-overlay {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: rgb(7 17 36 / 58%);
    backdrop-filter: blur(4px);
    cursor: pointer;
  }
}

.overlay-enter-active,
.overlay-leave-active {
  transition: opacity 0.2s ease;
}

.overlay-enter-from,
.overlay-leave-to {
  opacity: 0;
}
</style>
