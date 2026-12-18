<script setup lang="ts">
import BusinessesView from '@views/superadmin/BusinessesView.vue'

definePageMeta({
  layout: 'superadmin',
  middleware: 'superadmin-auth',
})
</script>

<template>
  <BusinessesView />
</template>
