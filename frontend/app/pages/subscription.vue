<script setup lang="ts">
import SubscriptionView from '@views/subscription/SubscriptionView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <SubscriptionView />
</template>
