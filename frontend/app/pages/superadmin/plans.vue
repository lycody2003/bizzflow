<script setup lang="ts">
import PlansView from '@views/superadmin/PlansView.vue'

definePageMeta({
  layout: 'superadmin',
  middleware: 'superadmin-auth',
})
</script>

<template>
  <PlansView />
</template>
