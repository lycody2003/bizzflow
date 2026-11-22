<script setup lang="ts">
import CustomersView from '@views/customers/CustomersView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <CustomersView />
</template>
