<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import SaleInvoice from '~/components/sales/SaleInvoice.vue'
import type { Sale } from '~/types/sales'
import type { Business } from '~/repositories/contracts/business.repository'

definePageMeta({
  layout: false,
})

interface InvoiceRenderPayload {
  sale: Sale
  business: Business
}

declare global {
  interface Window {
    __BIZZFLOW_INVOICE__?: InvoiceRenderPayload
  }
}

const invoice = ref<InvoiceRenderPayload | null>(null)

onMounted(async () => {
  const payload = window.__BIZZFLOW_INVOICE__

  if (!payload) {
    document.body.textContent = 'Invoice data is missing.'
    document.documentElement.dataset.invoiceError = 'Invoice data is missing.'
    return
  }

  invoice.value = payload

  // Wait for Vue to apply the reactive update to the DOM.
  await nextTick()

  // Wait for browser layout and paint.
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve())
    })
  })

  const invoiceElement = document.querySelector('.invoice')

  if (!invoiceElement || !invoiceElement.textContent?.trim()) {
    document.documentElement.dataset.invoiceError =
      'Invoice component rendered without content.'
    return
  }

  document.documentElement.dataset.invoiceReady = 'true'
})
</script>

<template>
  <main v-if="invoice" class="invoice-render">
    <SaleInvoice
      :sale="invoice.sale"
      :business="invoice.business"
    />
  </main>
</template>

<style>
html,
body {
  margin: 0;
  padding: 0;
  background: white;
}

.invoice-render {
  width: 210mm;
  margin: 0 auto;
}
</style>