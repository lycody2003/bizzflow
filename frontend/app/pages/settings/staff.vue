<script setup lang="ts">
import StaffView from '@views/settings/StaffView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <StaffView />
</template>
