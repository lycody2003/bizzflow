<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import useSubscriptionBillingService from '~/services/subscription/subscription-billing.service'
import type { BillingPayment } from '~/types/billing'
import { getApiErrorMessage } from '@utils/api-error'

const props = defineProps<{
  payment: BillingPayment
}>()

const emit = defineEmits<{
  verified: []
  cancelled: []
  expired: []
  closed: []
}>()

const billingService = useSubscriptionBillingService()

const verifying = ref(false)
const cancelling = ref(false)
const providerStatus = ref<string | null>(null)
const errorMessage = ref('')

let pollTimer: ReturnType<typeof setTimeout> | null = null
let disposed = false

const qrImageSrc = computed(() => {
  const image = props.payment.qrImage
  if (!image) return ''
  if (image.startsWith('data:image/') || image.startsWith('https://')) {
    return image
  }
  return ''
})

const safeDeeplink = computed(() => {
  const link = props.payment.abapayDeeplink
  if (!link) return ''
  if (link.startsWith('abamobilebank://') || link.startsWith('https://')) {
    return link
  }
  return ''
})

const safeCheckoutUrl = computed(() => {
  const url = props.payment.checkoutQrUrl
  if (!url || !url.startsWith('https://')) return ''
  return url
})

const formattedAmount = computed(() =>
  new Intl.NumberFormat('en-US', {
    minimumFractionDigits: props.payment.currency === 'USD' ? 2 : 0,
    maximumFractionDigits: props.payment.currency === 'USD' ? 2 : 0,
  }).format(props.payment.amount),
)

const expiryLabel = computed(() => {
  if (!props.payment.expiresAt) return ''

  const date = new Date(props.payment.expiresAt)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
})

function clearPoll() {
  if (pollTimer !== null) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
}

function schedulePoll(delay = 3000) {
  clearPoll()
  if (disposed) return

  pollTimer = setTimeout(() => {
    pollTimer = null
    void verifyPayment()
  }, delay)
}

async function verifyPayment(manual = false) {
  if (verifying.value || cancelling.value || disposed) return

  verifying.value = true
  if (manual) errorMessage.value = ''

  try {
    const result = await billingService.verifyPayment(props.payment.id)

    if (disposed) return

    providerStatus.value = result.providerPaymentStatus ?? null

    if (result.payment.status === 'succeeded') {
      clearPoll()
      emit('verified')
      return
    }

    if (result.payment.status === 'expired') {
      clearPoll()
      emit('expired')
      return
    }

    if (result.payment.status === 'cancelled') {
      clearPoll()
      emit('cancelled')
      return
    }

    if (result.payment.status === 'requires_review') {
      clearPoll()
      errorMessage.value =
        'PayWay confirmed a payment that does not match this subscription. Please contact the platform administrator.'
      return
    }

    schedulePoll(manual ? 2500 : 3000)
  } catch (error) {
    if (disposed) return

    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to check the payment status. Please try again.',
    )
    schedulePoll(4000)
  } finally {
    verifying.value = false
  }
}

async function cancelPayment() {
  if (verifying.value || cancelling.value || disposed) return

  cancelling.value = true
  errorMessage.value = ''
  clearPoll()

  try {
    await billingService.cancelPayment(props.payment.id)

    if (disposed) return

    emit('cancelled')
  } catch (error) {
    if (disposed) return

    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to cancel the payment. Please try checking its status.',
    )
    schedulePoll()
  } finally {
    cancelling.value = false
  }
}

function closeModal() {
  if (cancelling.value) return

  clearPoll()
  emit('closed')
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (!disposed) {
    event.preventDefault()
    event.returnValue = ''
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  schedulePoll(2500)
})

onBeforeUnmount(() => {
  disposed = true
  clearPoll()
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
  <Teleport to="body">
    <div class="subscription-payment-overlay" @click.self="closeModal">
      <section
        class="subscription-payment-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="subscription-payment-title"
      >
        <header class="payment-header">
          <div>
            <span class="payment-eyebrow">Subscription · ABA PayWay</span>
            <h2 id="subscription-payment-title">Pay with KHQR</h2>
            <p>{{ payment.planName }} · {{ payment.billingCycle }} subscription</p>
          </div>

          <button
            type="button"
            class="payment-close"
            aria-label="Close payment dialog"
            :disabled="cancelling"
            @click="closeModal"
          >
            ×
          </button>
        </header>

        <div class="payment-amount">
          <span>Amount to pay</span>
          <strong>{{ formattedAmount }} {{ payment.currency }}</strong>
        </div>

        <div class="qr-area">
          <div v-if="qrImageSrc" class="qr-frame">
            <img
              :src="qrImageSrc"
              :alt="`KHQR code for ${payment.planName} subscription`"
            >
          </div>

          <div v-else-if="payment.qrString" class="qr-missing">
            <Icon name="lucide:qr-code" />
            <p>
              The QR image could not be displayed. Open the PayWay checkout
              page below to continue.
            </p>
          </div>

          <div v-else class="qr-missing">
            <Icon name="lucide:loader-circle" />
            <p>The QR code is not ready yet. Check the payment status.</p>
          </div>

          <p class="qr-instruction">
            Scan with ABA Mobile or any KHQR-supported banking app, then wait
            for verification.
          </p>
        </div>

        <div
          v-if="safeCheckoutUrl || safeDeeplink"
          class="payment-links"
        >
          <a
            v-if="safeCheckoutUrl"
            :href="safeCheckoutUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="lucide:external-link" />
            Open PayWay checkout page
          </a>

          <a
            v-if="safeDeeplink"
            :href="safeDeeplink"
            class="payment-deeplink"
          >
            <Icon name="lucide:smartphone" />
            Open ABA Mobile
          </a>
        </div>

        <p v-if="expiryLabel" class="payment-expiry">
          <Icon name="lucide:clock-3" />
          KHQR valid until {{ expiryLabel }}
        </p>

        <p v-if="errorMessage" class="payment-error" role="alert">
          <Icon name="lucide:triangle-exclamation-point" />
          {{ errorMessage }}
        </p>

        <p v-if="providerStatus && providerStatus !== 'APPROVED'" class="payment-provider-status">
          PayWay status: {{ providerStatus }}
        </p>

        <div class="payment-actions">
          <button
            type="button"
            class="payment-primary"
            :disabled="verifying || cancelling"
            @click="verifyPayment(true)"
          >
            <Icon
              name="lucide:refresh-cw"
              :class="{ spinning: verifying }"
            />
            {{ verifying ? 'Checking status...' : 'Check payment status' }}
          </button>

          <button
            type="button"
            class="payment-secondary"
            :disabled="verifying || cancelling"
            @click="cancelPayment"
          >
            {{ cancelling ? 'Cancelling...' : 'Cancel payment' }}
          </button>
        </div>

        <p class="payment-note">
          <Icon name="lucide:shield-check" />
          Your plan activates automatically after PayWay confirms this payment.
          Keep this window open while paying.
        </p>
      </section>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.subscription-payment-overlay {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgb(15 23 42 / 58%);
  backdrop-filter: blur(3px);
}

.subscription-payment-modal {
  width: 100%;
  max-width: 430px;
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  padding: 22px;
  border: 1px solid #e5e7eb;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 26px 80px rgb(0 0 0 / 25%);
}

.payment-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;

  h2 {
    margin: 4px 0 4px;
    color: #172033;
    font-size: 22px;
    font-weight: 760;
    letter-spacing: -0.3px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 11px;
  }
}

.payment-eyebrow {
  color: #3156a3;
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.payment-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: #f3f4f6;
  color: #475467;
  cursor: pointer;
  font: inherit;
  font-size: 20px;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.payment-amount {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin: 16px 0 12px;
  padding: 11px 12px;
  border: 1px solid #e4e9f1;
  border-radius: 9px;
  background: #f8fafc;

  span {
    color: #667085;
    font-size: 10px;
    font-weight: 600;
  }

  strong {
    color: #172033;
    font-size: 19px;
    font-weight: 760;
    letter-spacing: -0.3px;
  }
}

.qr-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 9px;
  padding: 5px 0 7px;
}

.qr-frame {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 206px;
  height: 206px;
  padding: 7px;
  border: 1px solid #e5eaf2;
  border-radius: 12px;
  background: #fff;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
}

.qr-missing {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 206px;
  min-height: 160px;
  padding: 16px;
  border: 1px dashed #cdd8e8;
  border-radius: 12px;
  background: #fafcff;
  color: #98a2b3;
  font-size: 10px;
  text-align: center;

  > .iconify {
    font-size: 27px;
    color: #9bb1d6;
  }

  p {
    margin: 0;
    line-height: 1.5;
  }
}

.qr-instruction {
  max-width: 310px;
  margin: 0;
  color: #667085;
  font-size: 10px;
  line-height: 1.55;
  text-align: center;
}

.payment-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 7px;
  margin-top: 3px;

  a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 7px 9px;
    border: 1px solid #dce5f3;
    border-radius: 7px;
    background: #f8faff;
    color: #3156a3;
    font-size: 9px;
    font-weight: 700;
    text-decoration: none;

    &:hover {
      border-color: #b5c7e8;
    }

    > .iconify {
      font-size: 12px;
    }
  }
}

.payment-deeplink {
  background: #3156a3 !important;
  border-color: #3156a3 !important;
  color: #fff !important;
}

.payment-expiry {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  margin: 9px 0 0;
  color: #98a2b3;
  font-size: 9px;

  > .iconify {
    font-size: 12px;
  }
}

.payment-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 11px 0 0;
  padding: 9px 10px;
  border: 1px solid #fecdca;
  border-radius: 8px;
  background: #fef3f2;
  color: #b42318;
  font-size: 10px;
  line-height: 1.5;

  > .iconify {
    flex: none;
    margin-top: 1px;
    font-size: 13px;
  }
}

.payment-provider-status {
  margin: 9px 0 0;
  color: #98a2b3;
  font-size: 9px;
  text-align: center;
}

.payment-actions {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 15px;
}

.payment-primary,
.payment-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 700;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.payment-primary {
  border: 1px solid #3156a3;
  background: #3156a3;
  color: #fff;

  &:hover:not(:disabled) {
    background: #274886;
  }
}

.payment-secondary {
  border: 1px solid #d9dee9;
  background: #fff;
  color: #475467;

  &:hover:not(:disabled) {
    background: #f8fafc;
  }
}

.payment-note {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 5px;
  margin: 12px 0 0;
  color: #98a2b3;
  font-size: 9px;
  line-height: 1.45;
  text-align: center;

  > .iconify {
    flex: none;
    margin-top: 1px;
    color: #3156a3;
    font-size: 12px;
  }
}

.spinning {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
