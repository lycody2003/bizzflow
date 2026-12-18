<script setup lang="ts">
import PurchasesView from '@views/purchases/PurchasesView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <PurchasesView />
</template>
