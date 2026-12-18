<script setup lang="ts">
import { computed } from 'vue'
import type { Sale } from '../../types/sales'
import type { Business } from '../../repositories/contracts/business.repository'

const props = defineProps<{
  sale: Sale
  business: Business | null
}>()

const totalPaid = computed(() =>
  props.sale.payments.reduce(
    (total, payment) => total + Number(payment.amount || 0),
    0,
  ),
)

const outstanding = computed(() =>
  Math.max(0, Number(props.sale.grandTotal) - totalPaid.value),
)

function money(value: string | number | null | undefined) {
  const amount = Number(value || 0)

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: props.sale.currency,
    minimumFractionDigits: props.sale.currency === 'USD' ? 2 : 0,
    maximumFractionDigits: props.sale.currency === 'USD' ? 2 : 0,
  }).format(amount)
}

function formatDate(value: Date | string | null | undefined) {
  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function paymentMethodLabel(method: string) {
  const labels: Record<string, string> = {
    cash: 'Cash',
    bank_transfer: 'Bank Transfer',
    other: 'Other',
    payway: 'ABA PayWay / KHQR',
  }

  return labels[method] || method.replace('_', ' ')
}
</script>

<template>
  <article class="invoice">
    <header class="invoice-header">
      <div class="business">
        <img
          v-if="business?.logoUrl"
          :src="business.logoUrl"
          alt="Business logo"
          class="business-logo"
        >

        <div>
          <h1>{{ business?.name || 'Business' }}</h1>
          <p>SALES INVOICE</p>
        </div>
      </div>

      <div class="invoice-meta">
        <h2>INVOICE</h2>
        <p><strong>Invoice No:</strong> {{ sale.invoiceNumber || '—' }}</p>
        <p><strong>Date:</strong> {{ formatDate(sale.completedAt || sale.createdAt) }}</p>
        <p><strong>Status:</strong> {{ sale.status.toUpperCase() }}</p>
      </div>
    </header>

    <section class="customer-section">
      <h3>Bill To</h3>
      <p class="customer-name">
        {{ sale.customer?.companyName || sale.customer?.name || 'Walk-in Customer' }}
      </p>
      <p v-if="sale.customer?.contactPerson">
        Contact: {{ sale.customer.contactPerson }}
      </p>
      <p v-if="sale.customer?.phone">Phone: {{ sale.customer.phone }}</p>
      <p v-if="sale.customer?.email">Email: {{ sale.customer.email }}</p>
      <p v-if="sale.customer?.address">{{ sale.customer.address }}</p>
    </section>

    <table class="invoice-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Product</th>
          <th>SKU</th>
          <th class="number">Unit Price</th>
          <th class="number">Qty</th>
          <th class="number">Total</th>
        </tr>
      </thead>

      <tbody>
        <tr
          v-for="(item, index) in sale.items"
          :key="`${item.productId}-${index}`"
        >
          <td>{{ index + 1 }}</td>
          <td>
            <strong>{{ item.productName }}</strong>
            <small v-if="item.variantName">{{ item.variantName }}</small>
          </td>
          <td>{{ item.sku || '—' }}</td>
          <td class="number">{{ money(item.unitPrice) }}</td>
          <td class="number">{{ item.quantity }}</td>
          <td class="number">{{ money(item.lineTotal) }}</td>
        </tr>
      </tbody>
    </table>

    <section class="invoice-bottom">
      <div v-if="sale.notes" class="invoice-notes">
        <h3>Notes</h3>
        <p>{{ sale.notes }}</p>
      </div>

      <div class="totals">
        <div>
          <span>Subtotal</span>
          <strong>{{ money(sale.subtotal) }}</strong>
        </div>
        <div>
          <span>Discount</span>
          <strong>{{ money(sale.discountAmount) }}</strong>
        </div>
        <div class="grand-total">
          <span>Grand Total</span>
          <strong>{{ money(sale.grandTotal) }}</strong>
        </div>
        <div>
          <span>Total Paid</span>
          <strong>{{ money(totalPaid) }}</strong>
        </div>
        <div class="outstanding">
          <span>Outstanding</span>
          <strong>{{ money(outstanding) }}</strong>
        </div>
      </div>
    </section>

    <section v-if="sale.payments.length" class="payment-section">
      <h3>Payment History</h3>
      <table class="invoice-table payment-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Method</th>
            <th>Note</th>
            <th class="number">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(payment, index) in sale.payments" :key="index">
            <td>{{ formatDate(payment.paidAt) }}</td>
            <td>{{ paymentMethodLabel(payment.method) }}</td>
            <td>{{ payment.note || '—' }}</td>
            <td class="number">{{ money(payment.amount) }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <footer class="invoice-footer">
      <p>Thank you for your business!</p>
      <small>This invoice was generated electronically.</small>
    </footer>
  </article>
</template>

<style scoped lang="scss">
.invoice {
  width: 100%;
  max-width: 210mm;
  min-height: 250mm;
  margin: 0 auto;
  padding: 12mm;
  background: #fff;
  color: #172033;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 12px;
}

.invoice-header {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  padding-bottom: 24px;
  border-bottom: 2px solid #172033;
}

.business {
  display: flex;
  align-items: flex-start;
  gap: 14px;

  h1 {
    margin: 0 0 8px;
    font-size: 22px;
  }

  p {
    margin: 0;
    color: #667085;
    font-size: 11px;
    letter-spacing: 2px;
  }
}

.business-logo {
  width: 64px;
  height: 64px;
  object-fit: contain;
}

.invoice-meta {
  min-width: 190px;
  text-align: right;

  h2 {
    margin: 0 0 12px;
    font-size: 24px;
    letter-spacing: 2px;
  }

  p {
    margin: 5px 0;
  }
}

.customer-section {
  margin: 28px 0;

  h3 {
    margin: 0 0 10px;
    color: #667085;
    font-size: 11px;
    text-transform: uppercase;
  }

  p {
    margin: 4px 0;
  }

  .customer-name {
    font-size: 15px;
    font-weight: 700;
  }
}

.invoice-table {
  width: 100%;
  border-collapse: collapse;

  th,
  td {
    padding: 11px 8px;
    border-bottom: 1px solid #e6eaf0;
    text-align: left;
    vertical-align: top;
  }

  th {
    background: #f3f5f8;
    color: #344054;
    font-size: 10px;
    text-transform: uppercase;
  }

  small {
    display: block;
    margin-top: 4px;
    color: #667085;
  }

  .number {
    text-align: right;
    white-space: nowrap;
  }
}

.invoice-bottom {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 30px;
  margin-top: 24px;
}

.invoice-notes {
  max-width: 50%;

  h3 {
    margin-top: 0;
  }
}

.totals {
  width: 270px;
  max-width: 100%;
  margin-left: auto;

  > div {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 0;
    border-bottom: 1px solid #e6eaf0;
  }

  .grand-total {
    margin-top: 4px;
    padding: 12px 0;
    border-top: 2px solid #172033;
    font-size: 15px;
    font-weight: 700;
  }

  .outstanding {
    font-weight: 700;
  }
}

.payment-section {
  margin-top: 28px;

  h3 {
    margin-bottom: 12px;
  }
}

.payment-table th,
.payment-table td {
  padding: 8px;
}

.invoice-footer {
  margin-top: 48px;
  padding-top: 16px;
  border-top: 1px solid #e6eaf0;
  text-align: center;

  p {
    margin: 0 0 6px;
    font-weight: 700;
  }

  small {
    color: #667085;
  }
}

@media print {
  @page {
    size: A4;
    margin: 10mm;
  }

  html,
  body {
    margin: 0 !important;
    padding: 0 !important;
  }

  .invoice {
    width: 100%;
    max-width: none;
    min-height: 0;
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  .invoice-header,
  .customer-section,
  .invoice-bottom,
  .payment-section,
  .invoice-footer {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .invoice-table {
    break-inside: auto;
    page-break-inside: auto;
  }

  .invoice-table thead {
    display: table-header-group;
  }

  .invoice-table tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .invoice-footer {
    break-before: auto;
    page-break-before: auto;
  }
}
</style>
