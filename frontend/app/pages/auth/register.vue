
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import useAuthService from '../../services/auth.service'
import { getApiErrorMessage } from '@utils/api-error'
import type {
  RegistrationBusinessInfo,
  RegistrationOtpInput,
  RegistrationRequestItem,
  RegistrationRequestType,
} from '~/types/registration'

definePageMeta({
  middleware: 'guest',
  layout: 'auth',
})

const authService = useAuthService()
const route = useRoute()

type RegistrationStep = 'details' | 'otp' | 'pending'

const step = ref<RegistrationStep>('details')
const requestType = ref<RegistrationRequestType>('new_business')
const form = reactive({
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  businessName: '',
  requestedRoleId: '',
})

const showPassword = ref(false)
const errorMessage = ref('')
const noticeMessage = ref('')
const otp = ref('')
const otpEmail = ref('')
const otpExpiresAt = ref('')
const pendingRequest = ref<RegistrationRequestItem | null>(null)
const lastPayload = ref<RegistrationOtpInput | null>(null)
const submitting = ref(false)
const resending = ref(false)
const loadingBusiness = ref(false)
const businessInfo = ref<RegistrationBusinessInfo | null>(null)
const businessLoadError = ref('')
const resendCooldown = ref(0)

let cooldownTimer: ReturnType<typeof setInterval> | null = null

const inviteBusinessId = computed(() =>
  typeof route.query.businessId === 'string'
    ? route.query.businessId.trim()
    : '',
)

const canJoinBusiness = computed(() => !!inviteBusinessId.value)
const isLoading = computed(() => submitting.value || resending.value)

const stepNumber = computed(() => {
  if (step.value === 'details') return 1
  if (step.value === 'otp') return 2
  return 3
})

const heading = computed(() => {
  if (step.value === 'otp') return 'Check your inbox'
  if (step.value === 'pending') return 'Application submitted'
  if (requestType.value === 'staff_join') return 'Join your team on BizzFlow'
  return 'Open your BizzFlow account'
})

const subheading = computed(() => {
  if (step.value === 'otp') {
    return `Enter the 6-digit code we sent to ${otpEmail.value}. This verifies your email address.`
  }

  if (step.value === 'pending') {
    return 'Your email is verified. Your request is now in the approval queue.'
  }

  if (requestType.value === 'staff_join') {
    return 'Tell us who you are and choose the role you want. We will verify your email next.'
  }

  return 'Tell us who you are and name your business. We will verify your email next.'
})

const otpExpiryLabel = computed(() => {
  if (!otpExpiresAt.value) return ''

  const date = new Date(otpExpiresAt.value)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
})

const approvalExplanation = computed(() => {
  if (pendingRequest.value?.requestType === 'staff_join') {
    return 'The business owner or a BizzFlow Super Admin will review your request.'
  }

  return 'A BizzFlow Super Admin will review your business registration.'
})

function stopCooldown() {
  if (cooldownTimer) {
    clearInterval(cooldownTimer)
    cooldownTimer = null
  }
}

function startCooldown(seconds = 30) {
  stopCooldown()
  resendCooldown.value = seconds

  cooldownTimer = setInterval(() => {
    if (resendCooldown.value <= 1) {
      resendCooldown.value = 0
      stopCooldown()
      return
    }

    resendCooldown.value -= 1
  }, 1000)
}

async function loadBusinessInfo() {
  if (!inviteBusinessId.value) return

  loadingBusiness.value = true
  businessLoadError.value = ''

  try {
    const response = await authService.getRegistrationBusinessInfo(
      inviteBusinessId.value,
    )

    if (!response.data) {
      throw new Error(response.message || 'Unable to load this business invitation.')
    }

    const data = response.data
    businessInfo.value = data

    if (!form.requestedRoleId && data.roles.length) {
      form.requestedRoleId = data.roles[0]?.id ?? ''
    }
  } catch (error) {
    businessInfo.value = null
    businessLoadError.value = getApiErrorMessage(
      error,
      'This business invitation link is no longer valid.',
    )
  } finally {
    loadingBusiness.value = false
  }
}

function selectRequestType(type: RegistrationRequestType) {
  if (type === 'staff_join' && !canJoinBusiness.value) return

  requestType.value = type
  errorMessage.value = ''
  noticeMessage.value = ''
}

function buildPayload(): RegistrationOtpInput {
  return {
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    email: form.email.trim(),
    password: form.password,
    requestType: requestType.value,
    businessName:
      requestType.value === 'new_business'
        ? form.businessName.trim()
        : null,
    businessId:
      requestType.value === 'staff_join'
        ? inviteBusinessId.value
        : null,
    requestedRoleId:
      requestType.value === 'staff_join'
        ? form.requestedRoleId
        : null,
  }
}

async function handleRequestOtp(): Promise<void> {
  if (isLoading.value) return

  errorMessage.value = ''
  noticeMessage.value = ''

  if (requestType.value === 'staff_join') {
    if (!businessInfo.value) {
      errorMessage.value =
        businessLoadError.value ||
        'Ask your business owner for a valid staff registration link.'
      return
    }

    if (!form.requestedRoleId) {
      errorMessage.value = 'Please choose the role you want to request.'
      return
    }
  }

  const payload = buildPayload()
  lastPayload.value = payload
  submitting.value = true

  try {
    const response = await authService.requestRegistrationOtp(payload)
    const data = response.data

    if (!data) {
      throw new Error(response.message || 'Unable to send verification code.')
    }

    otpEmail.value = data.email
    otpExpiresAt.value = data.expiresAt
    otp.value = ''
    step.value = 'otp'
    startCooldown(30)
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to send the verification code. Please try again.',
    )
  } finally {
    submitting.value = false
  }
}

async function handleVerifyOtp(): Promise<void> {
  if (isLoading.value) return

  errorMessage.value = ''
  noticeMessage.value = ''

  if (!/^\d{6}$/.test(otp.value)) {
    errorMessage.value = 'Enter the 6-digit code from your email.'
    return
  }

  submitting.value = true

  try {
    const response = await authService.verifyRegistrationOtp({
      email: otpEmail.value,
      otp: otp.value,
    })

    if (!response.data) {
      throw new Error(response.message || 'Unable to verify this code.')
    }

    pendingRequest.value = response.data
    step.value = 'pending'
    stopCooldown()
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to verify the code. Please try again.',
    )
  } finally {
    submitting.value = false
  }
}

async function handleResendOtp(): Promise<void> {
  if (resendCooldown.value > 0 || resending.value || !lastPayload.value) return

  errorMessage.value = ''
  noticeMessage.value = ''
  resending.value = true

  try {
    const response = await authService.requestRegistrationOtp(lastPayload.value)
    const data = response.data

    if (!data) {
      throw new Error(response.message || 'Unable to resend the code.')
    }

    otpEmail.value = data.email
    otpExpiresAt.value = data.expiresAt
    otp.value = ''
    noticeMessage.value = `A new 6-digit code was sent to ${data.email}.`
    startCooldown(30)
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to resend the code. Please try again.',
    )
  } finally {
    resending.value = false
  }
}

function goBackToDetails() {
  if (isLoading.value) return

  step.value = 'details'
  otp.value = ''
  errorMessage.value = ''
  noticeMessage.value = ''
  stopCooldown()
}

onMounted(() => {
  if (canJoinBusiness.value) {
    requestType.value = 'staff_join'
    void loadBusinessInfo()
  }
})

onBeforeUnmount(stopCooldown)
</script>

<template>
  <main class="auth-page">
    <!-- Branding Section -->
    <section class="auth-brand">
      <div class="brand-background">
        <div class="brand-circle brand-circle-one" />
        <div class="brand-circle brand-circle-two" />
        <div class="brand-circle brand-circle-three" />
      </div>

      <div class="brand-content">
        <NuxtLink to="/auth/login" class="brand-logo">
          <img src="/bizzflow-icon.png" alt="BizzFlow" class="logo-icon">
          <span>BizzFlow</span>
        </NuxtLink>

        <div class="brand-message">
          <span class="eyebrow">
            OPEN YOUR BIZZFLOW WORKSPACE
          </span>

          <h1>
            Set up your shop.
            <span>Start selling today.</span>
          </h1>

          <p>
            Give your team one fast, connected workspace for sales,
            stock, customers, and every daily operation.
          </p>

          <div class="brand-features">
            <div class="feature-item">
              <span class="feature-check">✓</span>
              One POS for the whole team
            </div>

            <div class="feature-item">
              <span class="feature-check">✓</span>
              Sell, stock, and track in one place
            </div>

            <div class="feature-item">
              <span class="feature-check">✓</span>
              Secure access wherever you trade
            </div>
          </div>
        </div>

        <div class="brand-footer">
          <span>© 2026 BizzFlow. All rights reserved.</span>
          <span>Built for better business management.</span>
        </div>
      </div>
    </section>

    <!-- Register Form Section -->
    <section class="auth-form-section">
      <div class="auth-form-wrapper">
        <div class="mobile-logo">
          <NuxtLink to="/auth/login" class="brand-logo">
            <img src="/bizzflow-icon.png" alt="BizzFlow" class="logo-icon">
            <span>BizzFlow</span>
          </NuxtLink>
        </div>

        <ol class="auth-steps" aria-label="Registration progress">
          <li :class="{ active: stepNumber >= 1, current: stepNumber === 1 }">
            <span class="step-number">1</span>
            <span>Your details</span>
          </li>
          <li :class="{ active: stepNumber >= 2, current: stepNumber === 2 }">
            <span class="step-number">2</span>
            <span>Verify email</span>
          </li>
          <li :class="{ active: stepNumber >= 3, current: stepNumber === 3 }">
            <span class="step-number">3</span>
            <span>Approval</span>
          </li>
        </ol>

        <div class="form-heading">
          <span class="welcome-label">
            {{
              step === 'details'
                ? 'CREATE YOUR WORKSPACE'
                : step === 'otp'
                  ? 'EMAIL VERIFICATION'
                  : 'UNDER REVIEW'
            }}
          </span>

          <h2>{{ heading }}</h2>

          <p>{{ subheading }}</p>
        </div>

        <Transition name="error">
          <div v-if="errorMessage" class="error-message" role="alert">
            <span class="error-icon">!</span>
            <span>{{ errorMessage }}</span>
          </div>
        </Transition>

        <Transition name="error">
          <div v-if="noticeMessage" class="info-message" role="status">
            <span class="info-icon">✓</span>
            <span>{{ noticeMessage }}</span>
          </div>
        </Transition>

        <form
          v-if="step === 'details'"
          class="auth-form"
          @submit.prevent="handleRequestOtp"
        >
          <div class="account-type-grid" role="radiogroup" aria-label="Registration type">
            <button
              type="button"
              class="type-option"
              :class="{ selected: requestType === 'new_business' }"
              role="radio"
              :aria-checked="requestType === 'new_business'"
              :disabled="isLoading"
              @click="selectRequestType('new_business')"
            >
              <span class="type-option-icon"><Icon name="lucide:store" /></span>
              <span class="type-option-copy">
                <strong>New business</strong>
                <small>Create your own POS workspace</small>
              </span>
              <Icon
                v-if="requestType === 'new_business'"
                name="lucide:circle-check"
                class="type-option-check"
              />
            </button>

            <button
              type="button"
              class="type-option"
              :class="{ selected: requestType === 'staff_join' }"
              role="radio"
              :aria-checked="requestType === 'staff_join'"
              :disabled="!canJoinBusiness || isLoading"
              @click="selectRequestType('staff_join')"
            >
              <span class="type-option-icon"><Icon name="lucide:user-plus" /></span>
              <span class="type-option-copy">
                <strong>Join a business</strong>
                <small>
                  {{
                    businessInfo?.name ||
                    (canJoinBusiness ? 'Loading invitation...' : 'Use a staff invite link')
                  }}
                </small>
              </span>
              <Icon
                v-if="requestType === 'staff_join'"
                name="lucide:circle-check"
                class="type-option-check"
              />
            </button>
          </div>

          <p v-if="!canJoinBusiness" class="type-option-hint">
            Joining an existing business? Use the staff registration link
            shared by your business owner.
          </p>

          <div
            v-if="requestType === 'staff_join' && businessInfo"
            class="invite-business"
          >
            <span class="invite-business-icon"><Icon name="lucide:store" /></span>
            <div>
              <small>Requesting to join</small>
              <strong>{{ businessInfo.name }}</strong>
            </div>
            <span class="invite-business-tag">Staff invite</span>
          </div>

          <div
            v-if="requestType === 'staff_join' && businessLoadError"
            class="error-message"
          >
            <span class="error-icon">!</span>
            <span>{{ businessLoadError }}</span>
          </div>

          <div class="name-row">
            <div class="form-group">
              <label for="firstName">First name</label>
              <input
                id="firstName"
                v-model.trim="form.firstName"
                type="text"
                autocomplete="given-name"
                placeholder="First name"
                maxlength="50"
                required
                :disabled="isLoading"
              >
            </div>

            <div class="form-group">
              <label for="lastName">Last name</label>
              <input
                id="lastName"
                v-model.trim="form.lastName"
                type="text"
                autocomplete="family-name"
                placeholder="Last name"
                maxlength="50"
                required
                :disabled="isLoading"
              >
            </div>
          </div>

          <div class="form-group">
            <label for="email">Email address</label>
            <input
              id="email"
              v-model.trim="form.email"
              type="email"
              autocomplete="email"
              placeholder="you@example.com"
              required
              :disabled="isLoading"
            >
            <span class="field-hint">
              We will send your 6-digit verification code to this address.
            </span>
          </div>

          <div class="form-group">
            <label for="password">Password</label>
            <div class="password-wrapper">
              <input
                id="password"
                v-model="form.password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="new-password"
                placeholder="At least 8 characters"
                minlength="8"
                required
                :disabled="isLoading"
              >
              <button
                type="button"
                class="password-toggle"
                :aria-label="showPassword ? 'Hide password' : 'Show password'"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? 'Hide' : 'Show' }}
              </button>
            </div>
            <span class="field-hint">Use at least 8 characters.</span>
          </div>

          <div v-if="requestType === 'new_business'" class="form-group">
            <label for="businessName">Business name</label>
            <input
              id="businessName"
              v-model.trim="form.businessName"
              type="text"
              autocomplete="organization"
              placeholder="e.g. Maya's Counter"
              maxlength="150"
              required
              :disabled="isLoading"
            >
            <span class="field-hint">
              This will be the name of your BizzFlow workspace.
            </span>
          </div>

          <div
            v-if="requestType === 'staff_join' && businessInfo"
            class="form-group"
          >
            <label for="requestedRoleId">Role you are requesting</label>
            <select
              id="requestedRoleId"
              v-model="form.requestedRoleId"
              required
              :disabled="isLoading || loadingBusiness"
            >
              <option value="" disabled>Select a role</option>
              <option
                v-for="role in businessInfo.roles"
                :key="role.id"
                :value="role.id"
              >
                {{ role.name }}
              </option>
            </select>
            <span class="field-hint">
              The business owner chooses the final role when approving.
            </span>
          </div>

          <button type="submit" class="submit-button" :disabled="isLoading">
            <span v-if="isLoading" class="loading-spinner" />
            <span>{{ isLoading ? 'Sending code...' : 'Send verification code' }}</span>
            <span v-if="!isLoading" class="button-arrow">→</span>
          </button>
        </form>

        <form
          v-else-if="step === 'otp'"
          class="auth-form otp-form"
          @submit.prevent="handleVerifyOtp"
        >
          <div class="otp-inbox-card">
            <span class="otp-inbox-icon"><Icon name="lucide:mail" /></span>
            <div>
              <strong>Code sent to {{ otpEmail }}</strong>
              <small v-if="otpExpiryLabel">It expires at {{ otpExpiryLabel }}.</small>
            </div>
          </div>

          <div class="form-group">
            <label for="otp">6-digit verification code</label>
            <input
              id="otp"
              v-model.trim="otp"
              class="otp-input"
              type="text"
              inputmode="numeric"
              pattern="\d{6}"
              maxlength="6"
              autocomplete="one-time-code"
              placeholder="••••••"
              required
              :disabled="isLoading"
            >
            <span class="field-hint">
              We never share this code. Check your spam folder if it does not
              arrive.
            </span>
          </div>

          <button type="submit" class="submit-button" :disabled="isLoading">
            <span v-if="isLoading" class="loading-spinner" />
            <span>{{ isLoading ? 'Verifying...' : 'Verify email' }}</span>
            <span v-if="!isLoading" class="button-arrow">→</span>
          </button>

          <div class="otp-actions">
            <button
              type="button"
              class="otp-text-button"
              :disabled="isLoading || resendCooldown > 0"
              @click="handleResendOtp"
            >
              {{
                resendCooldown > 0
                  ? `Resend code in ${resendCooldown}s`
                  : 'Resend code'
              }}
            </button>
            <button
              type="button"
              class="otp-text-button"
              :disabled="isLoading"
              @click="goBackToDetails"
            >
              Change details
            </button>
          </div>
        </form>

        <div v-else class="pending-confirmation">
          <span class="pending-confirmation-icon">
            <Icon name="lucide:circle-check" />
          </span>
          <h3>Waiting for approval</h3>
          <p>{{ approvalExplanation }}</p>
          <p class="pending-confirmation-email">
            We will email <strong>{{ otpEmail }}</strong> as soon as your
            account is approved. After that, you can sign in with the password
            you created.
          </p>

          <div class="pending-summary">
            <div>
              <span>Request type</span>
              <strong>
                {{
                  pendingRequest?.requestType === 'staff_join'
                    ? 'Join a business'
                    : 'New business'
                }}
              </strong>
            </div>
            <div>
              <span>Business</span>
              <strong>
                {{
                  pendingRequest?.businessName ||
                  businessInfo?.name ||
                  'BizzFlow workspace'
                }}
              </strong>
            </div>
            <div>
              <span>Status</span>
              <strong class="pending-status">Pending approval</strong>
            </div>
          </div>

          <NuxtLink to="/auth/login" class="submit-button pending-login-button">
            Go to sign in <span>→</span>
          </NuxtLink>
        </div>

        <div class="auth-switch">
          <span>Already have an account?</span>
          <NuxtLink to="/auth/login">Sign in</NuxtLink>
        </div>

        <div class="form-footer">
          <span class="footer-lock">◇</span>
          Your business information is protected.
        </div>
      </div>
    </section>
  </main>
</template>

<style lang="scss" scoped>
.auth-page {
  min-height: 100vh;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  color: #172033;
  background: #fff;
}

// Branding

.auth-brand {
  position: relative;
  min-height: 100vh;
  display: flex;
  align-items: center;
  overflow: hidden;
  padding: 64px clamp(32px, 6vw, 88px);
  color: #fff;
  background: linear-gradient(145deg, #0b1b33 0%, #163a7a 100%);
}

.brand-background {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.brand-circle {
  position: absolute;
  border: 1px solid rgb(255 255 255 / 9%);
  border-radius: 50%;
}

.brand-circle-one {
  width: 620px;
  height: 620px;
  top: -210px;
  right: -250px;
}

.brand-circle-two {
  width: 440px;
  height: 440px;
  right: -160px;
  bottom: -170px;
}

.brand-circle-three {
  width: 260px;
  height: 260px;
  right: 30px;
  bottom: -120px;
}

.brand-content {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 540px;
  min-height: 650px;
  margin: auto;
  display: flex;
  flex-direction: column;
}

.brand-logo {
  width: fit-content;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: inherit;
  font-size: 22px;
  font-weight: 750;
  text-decoration: none;
}

.logo-icon {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: 12px;
  color: #fff;
  background: #2f5bff;
  font-size: 23px;
  font-weight: 800;
}

.brand-message {
  margin: auto 0;

  .eyebrow {
    color: #a6c8ff;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 2px;
  }

  h1 {
    max-width: 540px;
    margin: 24px 0 20px;
    font-size: clamp(34px, 4vw, 54px);
    font-weight: 750;
    line-height: 1.2;
    letter-spacing: -2px;

    span {
      display: block;
      color: #a6c8ff;
    }
  }

  p {
    max-width: 440px;
    margin: 0;
    color: #c1cde1;
    font-size: 15px;
    line-height: 1.9;
  }
}

.brand-features {
  display: flex;
  flex-direction: column;
  gap: 17px;
  margin-top: 35px;
}

.feature-item {
  display: flex;
  align-items: center;
  gap: 12px;
  color: #dce7f8;
  font-size: 13px;
}

.feature-check {
  width: 21px;
  height: 21px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: #a6c8ff;
  background: rgb(139 183 255 / 15%);
  font-size: 12px;
  font-weight: 700;
}

.brand-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  color: #9eacc5;
  font-size: 11px;
}

// Form

.auth-form-section {
  min-width: 0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 56px clamp(28px, 5vw, 80px);
}

.auth-form-wrapper {
  width: 100%;
  max-width: 440px;
  margin: auto;
}

.mobile-logo {
  display: none;
  margin-bottom: 45px;
  color: #172033;
}

.form-heading {
  margin-bottom: 30px;

  .welcome-label {
    color: #2f5bff;
    font-size: 11px;
    font-weight: 750;
    letter-spacing: 1.8px;
  }

  h2 {
    margin: 14px 0 10px;
    color: #172033;
    font-size: clamp(25px, 2.5vw, 32px);
    font-weight: 750;
    letter-spacing: -1px;
    line-height: 1.3;
  }

  p {
    margin: 0;
    color: #7b8495;
    font-size: 14px;
    line-height: 1.7;
  }
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 21px;
}

.name-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px;
}

.form-group {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 9px;

  label {
    color: #293449;
    font-size: 13px;
    font-weight: 650;
  }

  input {
    width: 100%;
    min-width: 0;
    height: 50px;
    padding: 0 15px;
    border: 1px solid #e0e5ed;
    border-radius: 9px;
    outline: none;
    color: #172033;
    background: #fff;
    font: inherit;
    font-size: 14px;
    transition: border-color 0.2s, box-shadow 0.2s;

    &::placeholder {
      color: #a5adba;
    }

    &:hover:not(:disabled) {
      border-color: #bdc8d9;
    }

    &:focus {
      border-color: #2f5bff;
      box-shadow: 0 0 0 3px rgb(47 91 255 / 10%);
    }

    &:disabled {
      background: #f8f9fb;
      cursor: not-allowed;
    }
  }
}

.password-wrapper {
  position: relative;

  input {
    padding-right: 70px;
  }
}

.password-toggle {
  position: absolute;
  top: 50%;
  right: 14px;
  transform: translateY(-50%);
  padding: 8px 4px;
  border: 0;
  color: #2f5bff;
  background: transparent;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    color: #1c43d6;
  }
}

.field-hint {
  color: #929baa;
  font-size: 11px;
}

// Error

.error-message {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid #fecaca;
  border-radius: 9px;
  color: #b42318;
  background: #fff1f0;
  font-size: 13px;
  line-height: 1.6;
}

.error-icon {
  width: 18px;
  height: 18px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: 50%;
  color: #fff;
  background: #dc5555;
  font-size: 11px;
  font-weight: 700;
}

.error-enter-active,
.error-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.error-enter-from,
.error-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

// Button

.submit-button {
  min-height: 51px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 3px;
  padding: 0 18px;
  border: 0;
  border-radius: 9px;
  color: #fff;
  background: #2f5bff;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.2s, transform 0.2s;

  &:hover:not(:disabled) {
    background: #1c43d6;
    transform: translateY(-1px);
  }

  &:active:not(:disabled) {
    transform: translateY(0);
  }

  &:disabled {
    opacity: 0.7;
    cursor: not-allowed;
  }
}

.button-arrow {
  font-size: 19px;
  line-height: 1;
}

.loading-spinner {
  width: 17px;
  height: 17px;
  border: 2px solid rgb(255 255 255 / 35%);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

// Footer

.auth-switch {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  margin: 27px 0 0;
  color: #7b8495;
  text-align: center;
  font-size: 13px;

  a {
    color: #2f5bff;
    font-weight: 700;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }
}

.form-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin-top: 45px;
  color: #a0a8b5;
  text-align: center;
  font-size: 11px;
}

.footer-lock {
  font-size: 15px;
}

// Tablet

@media (max-width: 1100px) {
  .auth-page {
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  }

  .auth-brand {
    padding: 45px 35px;
  }

  .brand-content {
    min-height: 600px;
  }

  .brand-message h1 {
    font-size: 37px;
  }

  .brand-footer {
    flex-direction: column;
  }

  .auth-form-section {
    padding: 45px 35px;
  }
}

// Mobile and small tablet

@media (max-width: 768px) {
  .auth-page {
    min-height: 100vh;
    display: block;
  }

  .auth-brand {
    display: none;
  }

  .auth-form-section {
    min-height: 100vh;
    align-items: flex-start;
    padding: 40px 28px;
  }

  .auth-form-wrapper {
    max-width: 460px;
    margin: auto;
  }

  .mobile-logo {
    display: block;
    margin-bottom: 45px;
  }

  .form-heading h2 {
    font-size: 30px;
  }
}

// Small mobile

@media (max-width: 480px) {
  .auth-form-section {
    padding: 28px 22px;
  }

  .mobile-logo {
    margin-bottom: 35px;
  }

  .form-heading {
    margin-bottom: 26px;

    h2 {
      font-size: 27px;
    }

    p {
      font-size: 13px;
    }
  }

  .auth-form {
    gap: 19px;
  }

  .name-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 19px;
  }

  .form-group input {
    height: 49px;
  }

  .submit-button {
    min-height: 50px;
  }

  .form-footer {
    margin-top: 38px;
  }
}

// Very small mobile

@media (max-width: 360px) {
  .auth-form-section {
    padding-right: 18px;
    padding-left: 18px;
  }

  .mobile-logo {
    margin-bottom: 30px;
  }

  .form-heading h2 {
    font-size: 24px;
  }
}

// Registration OTP and approval flow

.auth-steps {
  display: flex;
  gap: 6px;
  margin: 0 0 24px;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: 1;
    min-width: 0;
    color: #98a7ba;
    font-size: 9px;
    font-weight: 700;
    line-height: 1.25;

    &.active {
      color: #2f5bff;
    }

    &.current {
      color: #1c3f9f;
      font-weight: 800;
    }
  }
}

.step-number {
  display: grid;
  place-items: center;
  flex: none;
  width: 23px;
  height: 23px;
  border: 1px solid #dce6f3;
  border-radius: 50%;
  background: #f7faff;
  color: #8c9bb0;
  font-size: 10px;
  font-weight: 800;

  .active & {
    border-color: #b9c9ff;
    background: #edf2ff;
    color: #2f5bff;
  }

  .current & {
    border-color: #2f5bff;
    background: #2f5bff;
    color: #fff;
    box-shadow: 0 7px 14px -10px rgb(47 91 255 / 70%);
  }
}

.account-type-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}

.type-option {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  min-height: 66px;
  padding: 9px;
  border: 1px solid #dce6f3;
  border-radius: 14px;
  background: #fbfcff;
  color: #20324a;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    background 0.16s ease,
    box-shadow 0.16s ease;

  &:hover:not(:disabled) {
    border-color: #aebff0;
    background: #f6f9ff;
  }

  &.selected {
    border-color: #94aeff;
    background: #eff4ff;
    box-shadow: 0 8px 18px -14px rgb(47 91 255 / 50%);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.52;
  }
}

.type-option-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 31px;
  height: 31px;
  border-radius: 9px;
  background: #e9f0ff;
  color: #2f5bff;
  font-size: 16px;

  .selected & {
    background: #2f5bff;
    color: #fff;
  }
}

.type-option-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    color: #1b2c43;
    font-size: 10.5px;
    font-weight: 750;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    overflow: hidden;
    color: #8392a7;
    font-size: 8.5px;
    line-height: 1.35;
    text-overflow: ellipsis;
  }
}

.type-option-check {
  flex: none;
  margin-left: auto;
  color: #2f5bff;
  font-size: 16px;
}

.type-option-hint {
  margin: -12px 0 0;
  color: #8a99ac;
  font-size: 10px;
  line-height: 1.55;
}

.invite-business {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid #dce6fa;
  border-radius: 13px;
  background: #f5f8ff;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  small {
    color: #8b9ab0;
    font-size: 8px;
    font-weight: 750;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  strong {
    overflow: hidden;
    color: #263a55;
    font-size: 11px;
    font-weight: 750;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.invite-business-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 31px;
  height: 31px;
  border-radius: 9px;
  background: #e6efff;
  color: #2f5bff;
  font-size: 16px;
}

.invite-business-tag {
  margin-left: auto;
  padding: 4px 7px;
  border-radius: 999px;
  background: #d9f6e7;
  color: #147648;
  font-size: 8px;
  font-weight: 750;
  white-space: nowrap;
}

.form-group select {
  width: 100%;
  height: 49px;
  padding: 0 13px;
  border: 1px solid #d6e1f1;
  border-radius: 13px;
  background: #fbfcff;
  color: #1a2b40;
  font: inherit;
  font-size: 13px;
  outline: none;

  &:focus {
    border-color: #2f5bff;
    box-shadow: 0 0 0 4px rgb(47 91 255 / 12%);
  }
}

.info-message {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 18px;
  padding: 11px 12px;
  border: 1px solid #b7ebcd;
  border-radius: 12px;
  background: #ecfdf3;
  color: #027a48;
  font-size: 11px;
  line-height: 1.55;
}

.info-icon {
  flex: none;
  font-weight: 800;
}

.otp-inbox-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid #dce6fa;
  border-radius: 14px;
  background: #f5f8ff;

  > div {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  strong {
    overflow: hidden;
    color: #263a55;
    font-size: 11px;
    font-weight: 750;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: #8696ac;
    font-size: 9.5px;
  }
}

.otp-inbox-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 37px;
  height: 37px;
  border-radius: 11px;
  background: #2f5bff;
  color: #fff;
  font-size: 18px;
}

.otp-input {
  height: 58px !important;
  padding-right: 0.35em !important;
  padding-left: 0.35em !important;
  font-family: var(--font-display) !important;
  font-size: 25px !important;
  font-weight: 800 !important;
  letter-spacing: 0.35em;
  text-align: center;
}

.otp-actions {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-top: -9px;
}

.otp-text-button {
  padding: 4px;
  border: 0;
  background: transparent;
  color: #2f5bff;
  font: inherit;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.pending-confirmation {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 11px;
  padding-top: 3px;
  text-align: center;

  h3 {
    margin: 2px 0 0;
    color: #162840;
    font-family: var(--font-display);
    font-size: 23px;
    font-weight: 800;
    letter-spacing: -0.04em;
  }

  > p {
    max-width: 350px;
    margin: 0;
    color: #687991;
    font-size: 12px;
    line-height: 1.65;
  }
}

.pending-confirmation-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border: 1px solid #cbd9ff;
  border-radius: 50%;
  background: #eef3ff;
  color: #2f5bff;
  font-size: 33px;
  box-shadow: 0 12px 24px -18px rgb(47 91 255 / 70%);
}

.pending-confirmation-email {
  font-size: 11px !important;
}

.pending-summary {
  display: flex;
  flex-direction: column;
  width: 100%;
  margin-top: 4px;
  padding: 2px 12px;
  border: 1px solid #dce6f3;
  border-radius: 14px;
  background: #f8faff;

  > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 0;
    border-bottom: 1px solid #e8eef7;

    &:last-child {
      border-bottom: 0;
    }
  }

  span {
    color: #8c9bb0;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  strong {
    overflow: hidden;
    color: #2b3e58;
    font-size: 10.5px;
    font-weight: 750;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.pending-status {
  color: #9a6700 !important;
}

.pending-login-button {
  display: flex !important;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  margin-top: 7px;
  text-decoration: none;
}

@media (max-width: 480px) {
  .account-type-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .auth-steps li {
    font-size: 8px;
  }
}
</style>
