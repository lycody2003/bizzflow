<script setup lang="ts">
import PaymentIntegrationView from '@views/settings/PaymentIntegrationView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <PaymentIntegrationView />
</template>
