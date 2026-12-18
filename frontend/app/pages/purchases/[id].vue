<script setup lang="ts">
import PurchaseDetailView from '@views/purchases/PurchaseDetailView.vue'

definePageMeta({
  middleware: 'auth',
  layout: 'default',
})

const route = useRoute()
const purchaseId = computed(() => String(route.params.id || ''))
</script>

<template>
  <PurchaseDetailView :purchase-id="purchaseId" />
</template>
