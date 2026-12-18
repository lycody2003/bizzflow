<script setup lang="ts">
import { computed, ref } from 'vue'
import useSuperAdminAuthStore from '@stores/superadmin-auth.store'
import { getApiErrorMessage } from '@utils/api-error'

definePageMeta({
  layout: false,
  middleware: 'superadmin-guest',
})

const authStore = useSuperAdminAuthStore()
const email = ref('')
const password = ref('')
const showPassword = ref(false)
const errorMessage = ref('')

const isLoading = computed(() => authStore.isLoading.value)

async function handleLogin() {
  if (isLoading.value) return

  errorMessage.value = ''

  try {
    await authStore.login(email.value.trim(), password.value)
    await navigateTo('/superadmin')
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to sign in. Please check your details and try again.',
    )
  }
}
</script>

<template>
  <main class="admin-login-page">
    <section class="admin-login-brand">
      <div class="brand-top">
        <span class="brand-mark">B</span>
        <div>
          <strong>BizzFlow</strong>
          <span>Super Admin Console</span>
        </div>
      </div>

      <div class="brand-copy">
        <span class="brand-eyebrow">Platform administration</span>
        <h1>
          Control subscriptions.<br>
          Respect every business.
        </h1>
        <p>
          Build flexible plans, manage access and keep every business in
          control of its own point-of-sale data.
        </p>

        <div class="brand-points">
          <div>
            <span>01</span>
            Dynamic plans with selectable modules
          </div>
          <div>
            <span>02</span>
            Staff-seat limits by subscription
          </div>
          <div>
            <span>03</span>
            Business data stays private to its owner
          </div>
        </div>
      </div>

      <p class="brand-footer">BizzFlow platform control · Authorized access only</p>
    </section>

    <section class="admin-login-panel">
      <div class="admin-login-card">
        <span class="login-eyebrow">Super Admin</span>
        <h2>Sign in to the platform console</h2>
        <p class="login-subtitle">
          Manage subscription plans and business access from one place.
        </p>

        <p v-if="errorMessage" class="login-error" role="alert">
          <Icon name="lucide:triangle-exclamation-point" />
          {{ errorMessage }}
        </p>

        <form class="admin-login-form" @submit.prevent="handleLogin">
          <label class="login-field">
            <span>Admin email</span>
            <input
              v-model="email"
              type="email"
              name="email"
              autocomplete="username"
              placeholder="admin@example.com"
              required
              :disabled="isLoading"
            >
          </label>

          <label class="login-field">
            <span>Password</span>
            <div class="password-input">
              <input
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                name="password"
                autocomplete="current-password"
                placeholder="Enter your password"
                required
                :disabled="isLoading"
              >
              <button
                type="button"
                :aria-label="showPassword ? 'Hide password' : 'Show password'"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? 'Hide' : 'Show' }}
              </button>
            </div>
          </label>

          <button
            type="submit"
            class="login-submit"
            :disabled="isLoading"
          >
            <span v-if="isLoading" class="login-spinner" />
            {{ isLoading ? 'Signing in...' : 'Sign in as Super Admin' }}
            <Icon v-if="!isLoading" name="lucide:arrow-right" />
          </button>
        </form>

        <div class="login-note">
          <Icon name="lucide:shield-check" />
          <p>
            This console manages plans and access only. It never exposes
            business sales, products, customers, or inventory data.
          </p>
        </div>

        <NuxtLink to="/auth/login" class="business-link">
          <Icon name="lucide:arrow-left" />
          Business sign in
        </NuxtLink>
      </div>
    </section>
  </main>
</template>

<style scoped lang="scss">
.admin-login-page {
  display: grid;
  grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
  min-height: 100vh;
  background: #f5f8fc;
}

.admin-login-brand {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 42px 48px 32px;
  background:
    radial-gradient(circle at 88% 14%, rgb(106 149 245 / 24%), transparent 36%),
    radial-gradient(circle at 20% 88%, rgb(48 130 207 / 18%), transparent 34%),
    #102241;
  color: #fff;
}

.brand-top {
  display: flex;
  align-items: center;
  gap: 11px;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  strong {
    font-size: 18px;
    font-weight: 750;
  }

  span:not(.brand-mark) {
    color: #91a7c8;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 39px;
  height: 39px;
  border-radius: 10px;
  background: linear-gradient(145deg, #5b84e9, #2e58b1);
  font-size: 19px;
  font-weight: 800;
}

.brand-copy {
  max-width: 580px;

  h1 {
    margin: 10px 0 16px;
    font-size: clamp(31px, 3.5vw, 47px);
    font-weight: 760;
    letter-spacing: -1.3px;
    line-height: 1.14;
  }

  p {
    max-width: 480px;
    margin: 0;
    color: #a8bbd7;
    font-size: 14px;
    line-height: 1.75;
  }
}

.brand-eyebrow,
.login-eyebrow {
  display: block;
  color: #8db2ff;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.brand-points {
  display: flex;
  flex-direction: column;
  gap: 11px;
  margin-top: 30px;

  > div {
    display: flex;
    align-items: center;
    gap: 10px;
    color: #dce8fb;
    font-size: 12px;
  }

  span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    flex: none;
    border: 1px solid rgb(141 178 255 / 30%);
    border-radius: 7px;
    color: #9ebdff;
    font-size: 9px;
    font-weight: 750;
  }
}

.brand-footer {
  margin: 0;
  color: #6e87ac;
  font-size: 10px;
}

.admin-login-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px;
}

.admin-login-card {
  width: 100%;
  max-width: 420px;
}

.admin-login-card h2 {
  margin: 8px 0 8px;
  color: #172033;
  font-size: 25px;
  font-weight: 760;
  letter-spacing: -0.5px;
}

.login-eyebrow {
  color: #3156a3;
}

.login-subtitle {
  margin: 0 0 24px;
  color: #667085;
  font-size: 12px;
  line-height: 1.6;
}

.login-error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0 0 14px;
  padding: 10px 11px;
  border: 1px solid #fecdca;
  border-radius: 8px;
  background: #fef3f2;
  color: #b42318;
  font-size: 11px;
  line-height: 1.5;

  > .iconify {
    flex: none;
    margin-top: 1px;
    font-size: 14px;
  }
}

.admin-login-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.login-field {
  display: flex;
  flex-direction: column;
  gap: 5px;

  > span {
    color: #475467;
    font-size: 11px;
    font-weight: 650;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    height: 42px;
    padding: 0 12px;
    border: 1px solid #dfe5ee;
    border-radius: 9px;
    background: #fff;
    color: #344054;
    font: inherit;
    font-size: 12px;
    outline: none;

    &:focus {
      border-color: #8da5db;
      box-shadow: 0 0 0 3px rgb(49 86 163 / 10%);
    }

    &:disabled {
      opacity: 0.65;
    }
  }
}

.password-input {
  position: relative;

  input {
    padding-right: 54px;
  }

  button {
    position: absolute;
    top: 50%;
    right: 11px;
    padding: 0;
    border: 0;
    background: none;
    color: #3156a3;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;
    transform: translateY(-50%);
  }
}

.login-submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 43px;
  margin-top: 4px;
  border: 0;
  border-radius: 9px;
  background: #3156a3;
  color: #fff;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-weight: 700;

  &:hover:not(:disabled) {
    background: #274886;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }

  > .iconify {
    font-size: 16px;
  }
}

.login-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgb(255 255 255 / 35%);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.login-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 22px;
  padding: 11px 12px;
  border: 1px solid #dce6f9;
  border-radius: 9px;
  background: #f7faff;

  > .iconify {
    flex: none;
    margin-top: 1px;
    color: #3156a3;
    font-size: 14px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 10px;
    line-height: 1.6;
  }
}

.business-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 20px;
  color: #667085;
  font-size: 11px;
  font-weight: 600;
  text-decoration: none;

  &:hover {
    color: #3156a3;
  }

  > .iconify {
    font-size: 13px;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 900px) {
  .admin-login-page {
    grid-template-columns: 1fr;
  }

  .admin-login-brand {
    padding: 28px 24px 24px;
  }

  .brand-copy {
    margin: 38px 0 20px;

    h1 {
      font-size: 31px;
    }
  }

  .brand-points {
    gap: 8px;
    margin-top: 20px;
  }

  .brand-footer {
    margin-top: 18px;
  }

  .admin-login-panel {
    padding: 30px 22px 42px;
  }
}
</style>
