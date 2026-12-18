<script setup lang="ts">
import CreatePurchaseView from '@views/purchases/CreatePurchaseView.vue'

definePageMeta({ middleware: 'auth' })
</script>

<template>
  <CreatePurchaseView />
</template>
