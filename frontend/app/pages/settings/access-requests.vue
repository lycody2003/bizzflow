<script setup lang="ts">
import RegistrationApprovalsView from '@views/settings/RegistrationApprovalsView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <RegistrationApprovalsView />
</template>
