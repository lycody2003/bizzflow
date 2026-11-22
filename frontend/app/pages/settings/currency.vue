<script setup lang="ts">
import CurrencyView from '@views/settings/CurrencyView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <CurrencyView />
</template>
