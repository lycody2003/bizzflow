<script setup lang="ts">
import PaymentIntegrationView from '@views/superadmin/PaymentIntegrationView.vue'

definePageMeta({
  layout: 'superadmin',
  middleware: 'superadmin-auth',
})
</script>

<template>
  <PaymentIntegrationView />
</template>
