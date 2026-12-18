<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import type { SalesCurrency } from '~/types/sales'

const props = defineProps<{
  amount: string | number
  currency: SalesCurrency
  method: 'cash' | 'payway'
  invoiceNumber?: string | null
}>()

const emit = defineEmits<{
  close: []
}>()

const formattedAmount = computed(() =>
  new Intl.NumberFormat('en-US', {
    minimumFractionDigits: props.currency === 'USD' ? 2 : 0,
    maximumFractionDigits: props.currency === 'USD' ? 2 : 0,
  }).format(Number(props.amount)),
)

const methodLabel = computed(() =>
  props.method === 'payway' ? 'ABA PayWay / KHQR' : 'Cash',
)

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div class="success-overlay" @click.self="emit('close')">
      <section
        class="success-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="payment-success-title"
      >
        <div class="success-icon" aria-hidden="true">✓</div>

        <h2 id="payment-success-title">Thank you!</h2>
        <p class="success-subtitle">Payment received successfully.</p>

        <dl class="success-details">
          <div>
            <dt>Amount paid</dt>
            <dd>{{ formattedAmount }} {{ currency }}</dd>
          </div>

          <div>
            <dt>Payment method</dt>
            <dd>{{ methodLabel }}</dd>
          </div>

          <div v-if="invoiceNumber">
            <dt>Invoice</dt>
            <dd>{{ invoiceNumber }}</dd>
          </div>
        </dl>

        <button
          type="button"
          class="success-button"
          @click="emit('close')"
        >
          Done
        </button>
      </section>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.success-overlay {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgb(15 23 42 / 55%);
  backdrop-filter: blur(2px);
}

.success-modal {
  width: 100%;
  max-width: 390px;
  padding: 30px 26px 24px;
  border: 1px solid #e5e7eb;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 70px rgb(0 0 0 / 22%);
  text-align: center;
}

.success-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 62px;
  height: 62px;
  margin-bottom: 14px;
  border-radius: 50%;
  background: #ecfdf3;
  color: #027a48;
  font-size: 34px;
  font-weight: 700;
}

.success-modal h2 {
  margin: 0;
  color: #172033;
  font-size: 24px;
  font-weight: 750;
}

.success-subtitle {
  margin: 7px 0 22px;
  color: #667085;
  font-size: 14px;
}

.success-details {
  display: grid;
  gap: 11px;
  margin: 0 0 22px;
  padding: 15px;
  border-radius: 10px;
  background: #f8fafc;
  text-align: left;

  div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  dt {
    color: #667085;
    font-size: 12px;
  }

  dd {
    margin: 0;
    color: #172033;
    font-size: 13px;
    font-weight: 650;
    text-align: right;
    overflow-wrap: anywhere;
  }
}

.success-button {
  width: 100%;
  padding: 11px 16px;
  border: 0;
  border-radius: 8px;
  background: #16834b;
  color: #fff;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 700;

  &:hover {
    background: #116b3c;
  }
}
</style>
