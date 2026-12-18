<script setup lang="ts">
import OverviewView from '@views/superadmin/OverviewView.vue'

definePageMeta({
  layout: 'superadmin',
  middleware: 'superadmin-auth',
})
</script>

<template>
  <OverviewView />
</template>
