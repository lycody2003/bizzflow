<script setup lang="ts">
import RolesView from '../../../views/settings/RolesView.vue'

definePageMeta({
  middleware: 'auth',
})
</script>

<template>
  <RolesView />
</template>
