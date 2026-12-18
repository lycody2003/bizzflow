<script setup lang="ts">
import ReportsView from '@views/reports/ReportsView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <ReportsView />
</template>
