<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import useBusinessPaymentConfigService from '@services/business/business-payment-config.service'

import type {
  BusinessPaymentConfiguration,
  PaymentEnvironment,
} from '@repositories/contracts/business-payment-config.repository'

const service = useBusinessPaymentConfigService()

const environment = ref<PaymentEnvironment>('sandbox')
const configuration = ref<BusinessPaymentConfiguration | null>(null)

const loading = ref(true)
const saving = ref(false)
const activating = ref(false)
const deactivating = ref(false)
const editing = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)

const form = reactive({
  merchantId: '',
  apiKey: '',
})

const isConfigured = computed(() => configuration.value !== null)

const busy = computed(
  () => saving.value || activating.value || deactivating.value,
)

const environmentLabel = computed(() =>
  environment.value === 'sandbox' ? 'Sandbox' : 'Production',
)

function resetForm() {
  form.merchantId = configuration.value?.merchantId ?? ''
  form.apiKey = ''
}

async function loadConfiguration() {
  loading.value = true
  error.value = null
  success.value = null
  editing.value = false

  try {
    configuration.value = await service.get(environment.value)
    resetForm()
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to load PayWay configuration.'
  } finally {
    loading.value = false
  }
}

function startEditing() {
  error.value = null
  success.value = null
  resetForm()
  editing.value = true
}

function cancelEditing() {
  editing.value = false
  resetForm()
  error.value = null
}

async function saveConfiguration() {
  if (saving.value) return

  saving.value = true
  error.value = null
  success.value = null

  try {
    configuration.value = await service.save({
      environment: environment.value,
      merchantId: form.merchantId,
      apiKey: form.apiKey,
    })

    editing.value = false
    resetForm()
    success.value = 'PayWay credentials saved. Verify and activate them to use them at checkout.'
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to save PayWay credentials.'
  } finally {
    saving.value = false
  }
}

async function activateConfiguration() {
  if (busy.value) return

  activating.value = true
  error.value = null
  success.value = null

  try {
    configuration.value = await service.activate(environment.value)
    success.value =
      `ABA PayWay credentials verified. ${environmentLabel.value} payments are now active.`
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to verify and activate PayWay.'
  } finally {
    activating.value = false
  }
}

async function deactivateConfiguration() {
  if (busy.value) return

  deactivating.value = true
  error.value = null
  success.value = null

  try {
    configuration.value = await service.deactivate(environment.value)
    success.value =
      `${environmentLabel.value} PayWay payments have been disabled.`
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to deactivate PayWay.'
  } finally {
    deactivating.value = false
  }
}

watch(environment, () => {
  void loadConfiguration()
})

onMounted(() => {
  void loadConfiguration()
})
</script>

<template>
  <div class="payment-integration-management">
    <div class="environment-selector">
      <label for="payment-environment">Environment</label>
      <select
        id="payment-environment"
        v-model="environment"
        :disabled="loading || busy"
      >
        <option value="sandbox">Sandbox — Testing</option>
        <option value="production">Production — Live payments</option>
      </select>
    </div>

    <div v-if="loading" class="page-state" role="status">
      Loading {{ environmentLabel }} configuration...
    </div>

    <template v-else>
      <div v-if="error" class="alert alert-error" role="alert">
        {{ error }}
      </div>

      <div v-if="success" class="alert alert-success" role="status">
        {{ success }}
      </div>

      <section class="information-note">
        <strong>About ABA PayWay integration</strong>
        <p>
          Enter the Merchant ID and API Key provided by ABA PayWay for the
          selected environment. Sandbox and Production credentials are stored
          separately. Your API Key is encrypted before storage and is never
          returned to the frontend. Activating verifies the credentials with
          ABA PayWay without creating a charge.
        </p>
      </section>

      <section v-if="configuration && !editing" class="configuration-card">
        <div class="configuration-heading">
          <div>
            <h2>ABA PayWay</h2>
            <p>{{ environmentLabel }} configuration</p>
          </div>

          <span
            class="status-badge"
            :class="configuration.status === 'active' ? 'status-active' : 'status-disabled'"
          >
            {{ configuration.status === 'active' ? 'Active' : 'Disabled' }}
          </span>
        </div>

        <dl class="configuration-details">
          <div>
            <dt>Provider</dt>
            <dd>ABA PayWay</dd>
          </div>

          <div>
            <dt>Environment</dt>
            <dd>{{ environmentLabel }}</dd>
          </div>

          <div>
            <dt>Merchant ID</dt>
            <dd>{{ configuration.merchantId }}</dd>
          </div>

          <div>
            <dt>API Key</dt>
            <dd>••••••••••••••••</dd>
          </div>

          <div>
            <dt>Configuration status</dt>
            <dd>{{ configuration.status }}</dd>
          </div>
        </dl>

        <div v-if="configuration.status === 'disabled'" class="warning-note">
          Credentials are saved but payment processing is not activated.
          Verify and activate this configuration before accepting payments
          through it.
        </div>

        <div v-else class="active-note">
          PayWay is active. Customers can pay by ABA PayWay or KHQR from the
          sale checkout.
        </div>

        <div class="actions">
          <button
            v-if="configuration.status === 'disabled'"
            type="button"
            class="primary-button"
            :disabled="busy"
            @click="activateConfiguration"
          >
            {{
              activating
                ? 'Verifying with ABA PayWay...'
                : 'Verify & activate'
            }}
          </button>

          <button
            v-else
            type="button"
            class="secondary-button"
            :disabled="busy"
            @click="deactivateConfiguration"
          >
            {{ deactivating ? 'Deactivating...' : 'Deactivate' }}
          </button>

          <button
            type="button"
            class="secondary-button"
            :disabled="busy"
            @click="startEditing"
          >
            Update credentials
          </button>
        </div>
      </section>

      <section v-else-if="!editing" class="empty-state">
        <h2>No {{ environmentLabel }} credentials configured</h2>
        <p>
          Add the Merchant ID and API Key provided by ABA PayWay.
        </p>

        <button
          type="button"
          class="primary-button"
          :disabled="busy"
          @click="startEditing"
        >
          Configure PayWay
        </button>
      </section>

      <section v-else class="configuration-form-card">
        <h2>{{ isConfigured ? 'Update' : 'Configure' }} {{ environmentLabel }} credentials</h2>

        <form @submit.prevent="saveConfiguration">
          <div class="form-field">
            <label for="merchant-id">Merchant ID</label>
            <input
              id="merchant-id"
              v-model="form.merchantId"
              type="text"
              maxlength="30"
              autocomplete="off"
              required
              :disabled="saving"
              placeholder="Enter your PayWay Merchant ID"
            />
          </div>

          <div class="form-field">
            <label for="api-key">API Key</label>
            <input
              id="api-key"
              v-model="form.apiKey"
              type="password"
              maxlength="500"
              autocomplete="new-password"
              required
              :disabled="saving"
              placeholder="Enter your PayWay API Key"
            />
            <p v-if="isConfigured">
              For security, the existing API Key cannot be displayed.
              Enter a new API Key to replace the saved one.
            </p>
          </div>

          <div class="form-note">
            Your credentials are sent to BizzFlow over the authenticated API.
            The backend encrypts the API Key before saving it.
          </div>

          <div class="actions">
            <button
              type="submit"
              class="primary-button"
              :disabled="busy"
            >
              {{ saving ? 'Saving...' : 'Save credentials' }}
            </button>

            <button
              type="button"
              class="secondary-button"
              :disabled="busy"
              @click="cancelEditing"
            >
              Cancel
            </button>
          </div>
        </form>
      </section>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.payment-integration-management {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.environment-selector {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 360px;

  label {
    color: #344054;
    font-size: 14px;
    font-weight: 600;
  }

  select {
    width: 100%;
    padding: 11px 12px;
    border: 1px solid #d0d5dd;
    border-radius: 8px;
    background: #fff;
    color: #344054;
    font: inherit;
  }
}

.information-note,
.form-note {
  padding: 16px;
  border: 1px solid #dbeafe;
  border-radius: 8px;
  background: #eff6ff;
  color: #1c43d6;
  font-size: 14px;

  p {
    margin: 8px 0 0;
    line-height: 1.6;
  }
}

.warning-note {
  padding: 12px 14px;
  border-radius: 8px;
  background: #fffbeb;
  color: #92400e;
  font-size: 13px;
  line-height: 1.6;
}

.active-note {
  padding: 12px 14px;
  border-radius: 8px;
  background: #ecfdf3;
  color: #027a48;
  font-size: 13px;
  line-height: 1.6;
}

.configuration-card,
.configuration-form-card {
  padding: 20px;
  border: 1px solid #e5eaf2;
  border-radius: 10px;
}

.configuration-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;

  h2 {
    margin: 0;
    color: #182951;
    font-size: 18px;
  }

  p {
    margin: 6px 0 0;
    color: #718096;
    font-size: 13px;
  }
}

.status-badge {
  padding: 5px 10px;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 600;
  text-transform: capitalize;
}

.status-disabled {
  background: #fff7ed;
  color: #c2410c;
}

.status-active {
  background: #ecfdf3;
  color: #027a48;
}

.configuration-details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  margin: 0 0 20px;

  div {
    min-width: 0;
  }

  dt {
    margin-bottom: 6px;
    color: #718096;
    font-size: 13px;
  }

  dd {
    margin: 0;
    color: #182951;
    font-size: 14px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
}

.configuration-form-card {
  h2 {
    margin: 0 0 20px;
    color: #182951;
    font-size: 18px;
  }
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 18px;

  label {
    color: #344054;
    font-size: 14px;
    font-weight: 600;
  }

  input {
    width: 100%;
    box-sizing: border-box;
    padding: 11px 12px;
    border: 1px solid #d0d5dd;
    border-radius: 8px;
    font: inherit;

    &:focus {
      outline: 2px solid #cbd9ff;
      border-color: #5b7fff;
    }
  }

  p {
    margin: 0;
    color: #718096;
    font-size: 12px;
    line-height: 1.5;
  }
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 20px;
}

.primary-button,
.secondary-button {
  padding: 10px 16px;
  border: 0;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  font-weight: 600;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.primary-button {
  background: #2f5bff;
  color: #fff;
}

.secondary-button {
  border: 1px solid #d0d5dd;
  background: #fff;
  color: #344054;
}

.alert {
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 14px;
}

.alert-error {
  border: 1px solid #fed7d7;
  background: #fff5f5;
  color: #c53030;
}

.alert-success {
  border: 1px solid #c6f6d5;
  background: #f0fff4;
  color: #276749;
}

.empty-state,
.page-state {
  padding: 32px;
  border: 1px dashed #d0d5dd;
  border-radius: 10px;
  color: #718096;
  text-align: center;

  h2 {
    margin: 0 0 8px;
    color: #182951;
    font-size: 18px;
  }

  p {
    margin: 0 0 18px;
    font-size: 14px;
  }
}

@media (max-width: 640px) {
  .configuration-details {
    grid-template-columns: 1fr;
  }

  .configuration-card,
  .configuration-form-card {
    padding: 16px;
  }
}
</style>
