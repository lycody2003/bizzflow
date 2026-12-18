<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PayWayPayment, Sale, SalesCurrency } from '~/types/sales'
import { getApiErrorMessage } from '@utils/api-error'

const props = defineProps<{
  saleId: string
  businessId: string
  amount: string
  currency: SalesCurrency
}>()

const emit = defineEmits<{
  completed: [sale: Sale]
  cancelled: []
}>()

const { $saleService } = useNuxtApp()

type Phase = 'loading' | 'ready' | 'error' | 'requires_review'

const phase = ref<Phase>('loading')
const transaction = ref<PayWayPayment | null>(null)
const errorMessage = ref('')
const verifying = ref(false)
const cancelling = ref(false)
const providerStatus = ref<string | null>(null)

let pollTimer: ReturnType<typeof setTimeout> | null = null
let disposed = false

const idempotencyKey = ref(createIdempotencyKey())

function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }

  return `payway-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`
}

const formattedAmount = computed(() =>
  new Intl.NumberFormat('en-US', {
    minimumFractionDigits: props.currency === 'USD' ? 2 : 0,
    maximumFractionDigits: props.currency === 'USD' ? 2 : 0,
  }).format(Number(props.amount)),
)

const qrImageSrc = computed(() => {
  const image = transaction.value?.qrImage
  if (!image) return ''
  if (image.startsWith('data:image/') || image.startsWith('https://')) {
    return image
  }
  return ''
})

const safeDeeplink = computed(() => {
  const link = transaction.value?.abapayDeeplink
  if (!link) return ''
  if (link.startsWith('abamobilebank://') || link.startsWith('https://')) {
    return link
  }
  return ''
})

const safeCheckoutUrl = computed(() => {
  const url = transaction.value?.checkoutQrUrl
  if (!url || !url.startsWith('https://')) return ''
  return url
})

const expiryLabel = computed(() => {
  const expiresAt = transaction.value?.expiresAt
  if (!expiresAt) return ''

  const value = new Date(expiresAt)
  if (Number.isNaN(value.getTime())) return ''

  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(value)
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

async function startPayment() {
  if (verifying.value) return

  phase.value = 'loading'
  errorMessage.value = ''
  providerStatus.value = null
  idempotencyKey.value = createIdempotencyKey()

  try {
    const result = await $saleService.initiatePaywayPayment(
      props.saleId,
      props.businessId,
      idempotencyKey.value,
    )

    if (disposed) return

    transaction.value = result
    phase.value = 'ready'
    schedulePoll()
  } catch (error) {
    if (disposed) return
    phase.value = 'error'
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to start the ABA PayWay payment. Please refresh the sale and try again.',
    )
  }
}

async function verifyPayment() {
  const current = transaction.value

  if (
    !current ||
    verifying.value ||
    cancelling.value ||
    phase.value !== 'ready'
  ) {
    return
  }

  verifying.value = true
  errorMessage.value = ''

  try {
    const result = await $saleService.verifyPaywayPayment(
      props.saleId,
      props.businessId,
      current.paymentTransactionId,
    )

    if (disposed) return

    if (
      result.saleCompletionStatus === 'completed' &&
      result.sale
    ) {
      clearPoll()
      emit('completed', result.sale)
      return
    }

    if (result.saleCompletionStatus === 'requires_review') {
      clearPoll()
      phase.value = 'requires_review'
      errorMessage.value =
        'ABA PayWay confirmed the payment, but the sale needs manual review. Please contact an administrator before taking further action.'
      return
    }

    providerStatus.value = result.providerPaymentStatus ?? null
    schedulePoll()
  } catch (error) {
    clearPoll()
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to check the payment status. Please try again.',
    )

    // Leave the QR visible. The cashier can retry the check manually.
  } finally {
    verifying.value = false
  }
}

async function cancelPayment() {
  const current = transaction.value

  if (!current || cancelling.value || verifying.value) return

  cancelling.value = true
  errorMessage.value = ''
  clearPoll()

  try {
    await $saleService.cancelPaywayPayment(
      props.saleId,
      props.businessId,
      current.paymentTransactionId,
    )

    if (disposed) return

    transaction.value = null
    emit('cancelled')
  } catch (error) {
    if (disposed) return
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to cancel the PayWay payment. Please try again.',
    )
    schedulePoll()
  } finally {
    cancelling.value = false
  }
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (phase.value === 'ready' || phase.value === 'loading') {
    event.preventDefault()
    event.returnValue = ''
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  void startPayment()
})

onBeforeUnmount(() => {
  disposed = true
  clearPoll()
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<template>
  <Teleport to="body">
    <div class="payway-overlay">
      <section
        class="payway-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payway-modal-title"
      >
        <header class="payway-header">
          <div>
            <span class="payway-eyebrow">ABA PayWay</span>
            <h2 id="payway-modal-title">Pay with KHQR</h2>
          </div>

          <span class="payway-amount">
            {{ formattedAmount }} {{ currency }}
          </span>
        </header>

        <div v-if="phase === 'loading'" class="payway-state">
          <span class="payway-spinner" aria-hidden="true"></span>
          <p>Creating your KHQR payment...</p>
        </div>

        <div v-else-if="phase === 'error'" class="payway-state">
          <span class="payway-error-icon" aria-hidden="true">!</span>
          <h3>Payment couldn't start</h3>
          <p class="payway-error" role="alert">{{ errorMessage }}</p>

          <div class="payway-state-actions">
            <button
              type="button"
              class="payway-primary-button"
              @click="startPayment"
            >
              Try again
            </button>
            <button
              type="button"
              class="payway-text-button"
              @click="emit('cancelled')"
            >
              Back to payment options
            </button>
          </div>
        </div>

        <template v-else>
          <p class="payway-instruction">
            Ask the customer to scan this KHQR with ABA Mobile or any
            KHQR-supported banking app. The sale completes automatically after
            the payment is confirmed.
          </p>

          <div class="payway-qr-card">
            <img
              v-if="qrImageSrc"
              :src="qrImageSrc"
              class="payway-qr-image"
              alt="ABA PayWay KHQR payment code"
            />
            <p v-else class="payway-error">
              The KHQR image is not available. Cancel and try again.
            </p>
          </div>

          <div class="payway-links">
            <a
              v-if="safeDeeplink"
              :href="safeDeeplink"
              class="payway-link-button"
            >
              Open ABA Mobile to pay
            </a>
            <a
              v-if="safeCheckoutUrl"
              :href="safeCheckoutUrl"
              class="payway-link-button payway-link-secondary"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open KHQR checkout
            </a>
          </div>

          <p v-if="expiryLabel" class="payway-expiry">
            QR valid until <strong>{{ expiryLabel }}</strong>
            <span v-if="providerStatus"> · Status: {{ providerStatus }}</span>
          </p>

          <p v-if="errorMessage" class="payway-error" role="alert">
            {{ errorMessage }}
          </p>

          <div class="payway-actions">
            <button
              v-if="phase === 'ready'"
              type="button"
              class="payway-primary-button"
              :disabled="verifying || cancelling"
              @click="verifyPayment"
            >
              {{ verifying ? 'Checking payment...' : "I've paid — check status" }}
            </button>

            <button
              v-if="phase === 'ready'"
              type="button"
              class="payway-text-button"
              :disabled="verifying || cancelling"
              @click="cancelPayment"
            >
              {{ cancelling ? 'Cancelling...' : 'Cancel payment' }}
            </button>

            <button
              v-if="phase === 'requires_review'"
              type="button"
              class="payway-text-button"
              @click="emit('cancelled')"
            >
              Close
            </button>
          </div>

          <p v-if="phase === 'ready'" class="payway-footnote">
            Cancel this QR to switch back to cash. Reloading the page does
            not cancel the payment.
          </p>
        </template>
      </section>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.payway-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgb(15 23 42 / 55%);
  backdrop-filter: blur(2px);
}

.payway-modal {
  width: 100%;
  max-width: 440px;
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  padding: 24px;
  border: 1px solid #e5e7eb;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(0 0 0 / 22%);
}

.payway-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;

  h2 {
    margin: 4px 0 0;
    color: #172033;
    font-size: 21px;
    font-weight: 700;
  }
}

.payway-eyebrow {
  color: #3156a3;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.payway-amount {
  flex: none;
  padding: 7px 10px;
  border-radius: 8px;
  background: #f1f4fa;
  color: #172033;
  font-size: 14px;
  font-weight: 700;
}

.payway-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 26px 0 10px;
  color: #667085;
  text-align: center;

  p {
    margin: 0;
  }

  h3 {
    margin: 0;
    color: #172033;
    font-size: 16px;
    font-weight: 700;
  }
}

.payway-error-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: #fef3f2;
  color: #b42318;
  font-size: 22px;
  font-weight: 700;
}

.payway-state-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  width: 100%;

  .payway-primary-button,
  .payway-text-button {
    flex: 0 1 auto;
    min-width: 120px;
  }
}

.payway-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #dbe4f4;
  border-top-color: #3156a3;
  border-radius: 50%;
  animation: payway-spin 0.8s linear infinite;
}

@keyframes payway-spin {
  to {
    transform: rotate(360deg);
  }
}

.payway-instruction {
  margin: 0 0 16px;
  color: #475467;
  font-size: 13px;
  line-height: 1.6;
}

.payway-qr-card {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  padding: 10px;
  border: 1px solid #e8ecf2;
  border-radius: 12px;
  background: #f8fafc;
}

.payway-qr-image {
  display: block;
  width: 230px;
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  background: #fff;
}

.payway-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.payway-link-button {
  flex: 1 1 150px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #3156a3;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
}

.payway-link-secondary {
  background: #eef2fb;
  color: #3156a3;
}

.payway-expiry {
  margin: 14px 0 0;
  color: #667085;
  font-size: 12px;
}

.payway-error {
  margin: 12px 0 0;
  color: #b42318;
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.payway-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 18px;
}

.payway-primary-button,
.payway-text-button {
  padding: 10px 14px;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 600;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.payway-primary-button {
  flex: 1 1 200px;
  border: 0;
  background: #3156a3;
  color: #fff;
}

.payway-text-button {
  border: 1px solid #d0d5dd;
  background: #fff;
  color: #344054;
}

.payway-footnote {
  margin: 14px 0 0;
  color: #98a2b3;
  font-size: 11px;
  line-height: 1.5;
}
</style>
