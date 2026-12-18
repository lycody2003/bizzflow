<script setup lang="ts">
import SaleDetailView from '@views/sales/SaleDetailView.vue'

definePageMeta({
  middleware: 'auth',
  layout: 'default',
})

const route = useRoute()

const saleId = computed(() => String(route.params.id || ''))
</script>

<template>
  <SaleDetailView :sale-id="saleId" />
</template>