<script setup lang="ts">
import PaymentIntegrationManagement from '@components/settings/PaymentIntegrationManagement.vue'
</script>

<template>
  <div class="payment-integration-view">
    <header class="page-header">
      <div>
        <h1>Payment Integration</h1>
        <p>Configure your business ABA PayWay payment credentials.</p>
      </div>
    </header>

    <section class="settings-card">
      <PaymentIntegrationManagement />
    </section>
  </div>
</template>

<style lang="scss" scoped>
.payment-integration-view {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.page-header {
  h1 {
    margin: 0;
    color: #182951;
    font-size: 24px;
    font-weight: 700;
  }

  p {
    margin: 8px 0 0;
    color: #718096;
    font-size: 14px;
  }
}

.settings-card {
  padding: 24px;
  border: 1px solid #e5eaf2;
  border-radius: 12px;
  background: #fff;
}
</style>
