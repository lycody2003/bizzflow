<script setup lang="ts">
import RegistrationRequestsView from '@views/superadmin/RegistrationRequestsView.vue'

definePageMeta({
  layout: 'superadmin',
  middleware: 'superadmin-auth',
})
</script>

<template>
  <RegistrationRequestsView />
</template>
