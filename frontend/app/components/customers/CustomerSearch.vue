<script setup lang="ts">
import type {
  CustomerSortBy,
  CustomerStatus,
  CustomerType,
  SortOrder,
} from '@app-types/customer'

defineProps<{
  search: string
  customerType: CustomerType | ''
  status: CustomerStatus
  sortBy: CustomerSortBy
  sortOrder: SortOrder
}>()

const emit = defineEmits<{
  'update:search': [value: string]
  'update:customerType': [value: CustomerType | '']
  'update:status': [value: CustomerStatus]
  'update:sortBy': [value: CustomerSortBy]
  'update:sortOrder': [value: SortOrder]
  clear: []
}>()
</script>

<template>
  <section class="customer-search">
    <div class="search-field">
      <Icon name="lucide:search" />
      <input
        :value="search"
        type="search"
        placeholder="Search customer code, name, phone or email..."
        @input="emit('update:search', ($event.target as HTMLInputElement).value)"
      >
    </div>

    <select
      :value="customerType"
      aria-label="Customer type"
      @change="emit('update:customerType', ($event.target as HTMLSelectElement).value as CustomerType | '')"
    >
      <option value="">All customer types</option>
      <option value="individual">Individual</option>
      <option value="business">Business</option>
    </select>

    <select
      :value="status"
      aria-label="Customer status"
      @change="emit('update:status', ($event.target as HTMLSelectElement).value as CustomerStatus)"
    >
      <option value="active">Active</option>
      <option value="inactive">Inactive</option>
      <option value="all">All statuses</option>
    </select>

    <select
      :value="sortBy"
      aria-label="Sort customers by"
      @change="emit('update:sortBy', ($event.target as HTMLSelectElement).value as CustomerSortBy)"
    >
      <option value="createdAt">Created date</option>
      <option value="customerCode">Customer code</option>
      <option value="name">Name</option>
      <option value="companyName">Company name</option>
    </select>

    <button
      type="button"
      class="sort-button"
      :aria-label="sortOrder === 'asc' ? 'Sort descending' : 'Sort ascending'"
      @click="emit('update:sortOrder', sortOrder === 'asc' ? 'desc' : 'asc')"
    >
      <Icon :name="sortOrder === 'asc' ? 'lucide:arrow-up' : 'lucide:arrow-down'" />
      {{ sortOrder === 'asc' ? 'Ascending' : 'Descending' }}
    </button>

    <button type="button" class="clear-button" @click="emit('clear')">
      Clear
    </button>
  </section>
</template>

<style scoped lang="scss">
.customer-search {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 18px;

  select,
  input,
  button {
    min-height: 40px;
    border: 1px solid #e5e7eb;
    border-radius: 7px;
    background: #fff;
    color: #374151;
    font-size: 12px;
  }

  select {
    padding: 0 10px;
  }
}

.search-field {
  display: flex;
  flex: 1 1 280px;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 11px;
  border: 1px solid #e5e7eb;
  border-radius: 7px;
  color: #9ca3af;

  input {
    width: 100%;
    min-width: 0;
    border: 0;
    outline: none;
  }
}

.sort-button,
.clear-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  cursor: pointer;
}

.clear-button {
  color: #64748b;
}

@media (max-width: 700px) {
  .customer-search > * {
    flex: 1 1 100%;
  }
}
</style>
