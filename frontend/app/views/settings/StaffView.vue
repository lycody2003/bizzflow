<script setup lang="ts">
import StaffManagement from '@components/settings/StaffManagement.vue'
</script>

<template>
  <div class="staff-view">
    <header class="page-header">
      <div>
        <h1>Staff</h1>
        <p>Create staff logins and control what each staff member can access.</p>
      </div>
    </header>

    <section class="settings-card">
      <StaffManagement />
    </section>
  </div>
</template>

<style scoped lang="scss">
.staff-view {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.page-header {
  h1 {
    margin: 0;
    color: #182951;
    font-size: 24px;
    font-weight: 700;
  }

  p {
    margin: 8px 0 0;
    color: #718096;
    font-size: 14px;
  }
}

.settings-card {
  padding: 24px;
  border: 1px solid #e5eaf2;
  border-radius: 12px;
  background: #fff;
}
</style>
