<script setup lang="ts">
import SalesView from '@views/sales/SalesView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <SalesView />
</template>
