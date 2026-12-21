<script setup lang="ts">
import { computed } from 'vue'
import useAuthStore from '@stores/auth.store'

definePageMeta({
  middleware: 'auth',
  layout: false,
})

const authStore = useAuthStore()
const subscriptionRequired = computed(
  () => authStore.user.value?.subscription?.status !== 'active',
)

async function logout() {
  await authStore.logout()
}
</script>

<template>
  <main class="access-denied-page">
    <section class="access-denied-card">
      <span class="access-denied-icon">!</span>
      <span class="eyebrow">
        {{ subscriptionRequired ? 'Subscription required' : 'Access restricted' }}
      </span>
      <h1>
        {{
          subscriptionRequired
            ? 'Your business subscription is not active'
            : 'No modules are enabled for your account'
        }}
      </h1>
      <p v-if="subscriptionRequired">
        Ask your business owner to renew the subscription. Once the business
        has an active plan, your role permissions will be available again.
      </p>
      <p v-else>
        Your role does not currently include access to any workspace modules.
        Ask your business owner to update your role permissions.
      </p>

      <button type="button" class="logout-button" @click="logout">
        Sign out
      </button>
      <p
        v-if="authStore.logoutError.value"
        class="logout-error"
        role="alert"
      >
        {{ authStore.logoutError.value }}
      </p>
    </section>
  </main>
</template>

<style scoped lang="scss">
.access-denied-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 24px;
  background: #f5f7fb;
}

.access-denied-card {
  width: 100%;
  max-width: 460px;
  padding: 34px 30px;
  border: 1px solid #e5eaf2;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 20px 60px rgb(16 24 40 / 8%);
  text-align: center;

  h1 {
    margin: 10px 0 10px;
    color: #172033;
    font-size: 23px;
    line-height: 1.3;
  }

  p {
    margin: 0 0 22px;
    color: #667085;
    font-size: 13px;
    line-height: 1.65;
  }
}

.access-denied-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  margin-bottom: 14px;
  border-radius: 50%;
  background: #fff7ed;
  color: #c2410c;
  font-size: 26px;
  font-weight: 750;
}

.eyebrow {
  display: block;
  color: #2f5bff;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.logout-button {
  padding: 10px 20px;
  border: 0;
  border-radius: 8px;
  background: #2f5bff;
  color: #fff;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
}

.logout-error {
  margin: 14px 0 0;
  color: #b42318;
  font-size: 12px;
  line-height: 1.5;
}
</style>
