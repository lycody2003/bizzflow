<script setup lang="ts">
import CreatePurchaseView from '@views/purchases/CreatePurchaseView.vue'

definePageMeta({
  middleware: 'auth',
  layout: 'default',
})

const route = useRoute()
const purchaseId = computed(() => String(route.params.id || ''))
</script>

<template>
  <CreatePurchaseView :purchase-id="purchaseId" />
</template>
