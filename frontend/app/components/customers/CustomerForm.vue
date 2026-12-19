<script setup lang="ts">
import { reactive, watch } from 'vue'
import type {
  Customer,
  CreateCustomerInput,
  UpdateCustomerInput,
} from '@app-types/customer'

const props = defineProps<{
  submitting: boolean
  initialCustomer: Customer | null
  error?: string
}>()

const emit = defineEmits<{
  submit: [payload: CreateCustomerInput | UpdateCustomerInput]
  cancel: []
}>()

const form = reactive({
  customerType: 'individual' as 'individual' | 'business',
  name: '',
  companyName: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
})

watch(
  () => props.initialCustomer,
  customer => {
    form.customerType = customer?.customerType ?? 'individual'
    form.name = customer?.name ?? ''
    form.companyName = customer?.companyName ?? ''
    form.contactPerson = customer?.contactPerson ?? ''
    form.phone = customer?.phone ?? ''
    form.email = customer?.email ?? ''
    form.address = customer?.address ?? ''
    form.notes = customer?.notes ?? ''
  },
  { immediate: true },
)

function handleSubmit() {
  const common = {
    contactPerson: form.contactPerson.trim() || null,
    phone: form.phone.trim() || null,
    email: form.email.trim() || null,
    address: form.address.trim() || null,
    notes: form.notes.trim() || null,
  }

  if (props.initialCustomer) {
    const payload: UpdateCustomerInput = form.customerType === 'individual'
      ? { ...common, name: form.name.trim() }
      : { ...common, companyName: form.companyName.trim() }

    emit('submit', payload)
    return
  }

  const payload: CreateCustomerInput = form.customerType === 'individual'
    ? { ...common, customerType: 'individual', name: form.name.trim() }
    : { ...common, customerType: 'business', companyName: form.companyName.trim() }

  emit('submit', payload)
}
</script>

<template>
  <div class="form-overlay" @click.self="emit('cancel')">
    <section class="customer-form" role="dialog" aria-modal="true">
      <header class="form-header">
        <div>
          <h2>{{ initialCustomer ? 'Edit Customer' : 'Add Customer' }}</h2>
          <p>Enter the customer information below.</p>
        </div>
        <button type="button" class="close-button" :disabled="submitting" @click="emit('cancel')">
          <Icon name="lucide:x" />
        </button>
      </header>

      <form @submit.prevent="handleSubmit">
        <div class="form-body">
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>

          <label>
            Customer type
            <select v-model="form.customerType" :disabled="!!initialCustomer || submitting">
              <option value="individual">Individual</option>
              <option value="business">Business</option>
            </select>
          </label>

          <label v-if="form.customerType === 'individual'">
            Customer name <span>*</span>
            <input v-model.trim="form.name" required minlength="2" maxlength="150" placeholder="Enter customer name">
          </label>

          <label v-else>
            Company name <span>*</span>
            <input v-model.trim="form.companyName" required minlength="2" maxlength="150" placeholder="Enter company name">
          </label>

          <label>
            Contact person
            <input v-model="form.contactPerson" maxlength="150" placeholder="Enter contact person">
          </label>

          <div class="form-grid">
            <label>
              Phone
              <input v-model="form.phone" type="tel" maxlength="30" placeholder="Phone number">
            </label>
            <label>
              Email
              <input v-model="form.email" type="email" maxlength="150" placeholder="Email address">
            </label>
          </div>

          <label>
            Address
            <textarea v-model="form.address" rows="2" maxlength="500" placeholder="Customer address" />
          </label>

          <label>
            Notes
            <textarea v-model="form.notes" rows="3" maxlength="1000" placeholder="Additional notes" />
          </label>
        </div>

        <footer class="form-actions">
          <button type="button" class="cancel-button" :disabled="submitting" @click="emit('cancel')">
            Cancel
          </button>
          <button type="submit" class="submit-button" :disabled="submitting">
            <Icon v-if="submitting" name="lucide:loader-circle" class="spin" />
            {{ submitting ? 'Saving...' : initialCustomer ? 'Save Changes' : 'Create Customer' }}
          </button>
        </footer>
      </form>
    </section>
  </div>
</template>

<style scoped lang="scss">
.form-overlay {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overflow-y: auto;
  background: rgb(15 23 42 / 50%);
}

.customer-form {
  width: 100%;
  max-width: 560px;
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 20px 60px rgb(0 0 0 / 18%);
}

.form-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 22px 24px;
  border-bottom: 1px solid #f1f5f9;

  h2 {
    margin: 0;
    color: #111827;
    font-size: 18px;
  }

  p {
    margin: 6px 0 0;
    color: #64748b;
    font-size: 12px;
  }
}

.close-button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 6px;
  background: #f8fafc;
  color: #64748b;
  cursor: pointer;
}

.form-body {
  display: grid;
  gap: 15px;
  padding: 22px 24px;

  label {
    display: grid;
    gap: 7px;
    color: #374151;
    font-size: 12px;
    font-weight: 500;
  }

  label span {
    display: inline;
    color: #dc2626;
  }

  input,
  select,
  textarea {
    width: 100%;
    min-height: 39px;
    padding: 9px 11px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    outline: none;
    color: #1f2937;
    font: inherit;
    font-weight: 400;
  }

  textarea {
    resize: vertical;
  }

  input:focus,
  select:focus,
  textarea:focus {
    border-color: #2f5bff;
  }

  select:disabled {
    background: #f8fafc;
    color: #64748b;
  }
}

.form-error {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid #fecdca;
  border-radius: 6px;
  background: #fef3f2;
  color: #b42318;
  font-size: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 24px;
  border-top: 1px solid #f1f5f9;

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 39px;
    padding: 0 15px;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    font-size: 12px;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.cancel-button {
  background: #fff;
  color: #374151;
}

.submit-button {
  border-color: #2f5bff !important;
  background: #2f5bff;
  color: #fff;
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 520px) {
  .form-grid {
    grid-template-columns: 1fr;
  }

  .form-header,
  .form-body {
    padding-right: 18px;
    padding-left: 18px;
  }

  .form-actions {
    padding-right: 18px;
    padding-left: 18px;
  }
}
</style>
