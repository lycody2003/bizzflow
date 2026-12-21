<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import useSuperAdminService from '~/services/superadmin/superadmin.service'
import type {
  PlatformPaymentEnvironment,
  SuperAdminPaymentConfig,
} from '~/types/superadmin'
import { getApiErrorMessage } from '@utils/api-error'

const service = useSuperAdminService()

const environment = ref<PlatformPaymentEnvironment>('sandbox')
const configuration = ref<SuperAdminPaymentConfig | null>(null)

const loading = ref(true)
const saving = ref(false)
const activating = ref(false)
const deactivating = ref(false)
const editing = ref(false)
const errorMessage = ref('')
const successMessage = ref('')

const form = reactive({
  merchantId: '',
  apiKey: '',
})

const environmentLabel = computed(() =>
  environment.value === 'sandbox' ? 'Sandbox' : 'Production',
)

const busy = computed(
  () => saving.value || activating.value || deactivating.value,
)

function resetForm() {
  form.merchantId = configuration.value?.merchantId ?? ''
  form.apiKey = ''
}

async function loadConfiguration() {
  loading.value = true
  errorMessage.value = ''
  successMessage.value = ''
  editing.value = false

  try {
    configuration.value = await service.getPlatformPaymentConfig(environment.value)
    resetForm()
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load platform PayWay configuration.',
    )
  } finally {
    loading.value = false
  }
}

function startEditing() {
  errorMessage.value = ''
  successMessage.value = ''
  editing.value = true
  resetForm()
}

function cancelEditing() {
  editing.value = false
  resetForm()
  errorMessage.value = ''
}

async function saveConfiguration() {
  if (saving.value) return

  saving.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    configuration.value = await service.savePlatformPaymentConfig({
      environment: environment.value,
      merchantId: form.merchantId,
      apiKey: form.apiKey,
    })

    editing.value = false
    resetForm()
    successMessage.value =
      'PayWay credentials saved. Verify and activate them to accept subscription KHQR payments.'
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to save platform PayWay credentials.',
    )
  } finally {
    saving.value = false
  }
}

async function activateConfiguration() {
  if (busy.value) return

  activating.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    configuration.value = await service.activatePlatformPaymentConfig(
      environment.value,
    )
    successMessage.value =
      `${environmentLabel.value} platform PayWay credentials verified. Subscription KHQR payments are now active.`
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to verify and activate platform PayWay.',
    )
  } finally {
    activating.value = false
  }
}

async function deactivateConfiguration() {
  if (busy.value) return

  deactivating.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    configuration.value = await service.deactivatePlatformPaymentConfig(
      environment.value,
    )
    successMessage.value =
      `${environmentLabel.value} platform KHQR subscription payments have been disabled.`
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to deactivate platform PayWay.',
    )
  } finally {
    deactivating.value = false
  }
}

watch(environment, () => {
  void loadConfiguration()
})

onMounted(loadConfiguration)
</script>

<template>
  <div class="superadmin-view">
    <header class="admin-page-heading">
      <div>
        <span class="eyebrow">Platform billing</span>
        <h1>Payment Integration</h1>
        <p>
          Configure the platform's ABA PayWay account for owner subscription
          payments through KHQR.
        </p>
      </div>

      <span class="environment-chip">
        <Icon name="lucide:landmark" />
        {{ environmentLabel }} environment
      </span>
    </header>

    <div class="platform-note">
      <span class="platform-note-icon"><Icon name="lucide:shield-check" /></span>
      <div>
        <strong>Platform subscription account — not business POS credentials</strong>
        <p>
          This PayWay integration is used only when a business owner purchases
          or renews a BizzFlow subscription. Business payment integrations stay
          fully separate and are never exposed here.
        </p>
      </div>
    </div>

    <section class="environment-bar">
      <label for="platform-payment-environment">Configuration environment</label>
      <select
        id="platform-payment-environment"
        v-model="environment"
        :disabled="loading || busy"
      >
        <option value="sandbox">Sandbox — testing</option>
        <option value="production">Production — live payments</option>
      </select>
    </section>

    <div v-if="successMessage" class="admin-alert alert-success" role="status">
      <Icon name="lucide:circle-check" />
      <span class="admin-alert-message">{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="successMessage = ''">×</button>
    </div>

    <div v-if="errorMessage" class="admin-alert alert-error" role="alert">
      <Icon name="lucide:triangle-exclamation-point" />
      <span class="admin-alert-message">{{ errorMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="errorMessage = ''">×</button>
    </div>

    <div v-if="loading" class="admin-state" role="status">
      <span class="admin-spinner" />
      <p>Loading {{ environmentLabel }} payment configuration...</p>
    </div>

    <template v-else>
      <section v-if="configuration && !editing" class="config-card">
        <div class="config-heading">
          <div class="config-heading-left">
            <span class="config-icon"><Icon name="lucide:credit-card" /></span>
            <div>
              <h2>ABA PayWay</h2>
              <p>{{ environmentLabel }} · Subscription KHQR payments</p>
            </div>
          </div>

          <span
            class="config-status"
            :class="configuration.status === 'active' ? 'status-active' : 'status-disabled'"
          >
            <span />
            {{ configuration.status === 'active' ? 'Active' : 'Disabled' }}
          </span>
        </div>

        <dl class="config-details">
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
        </dl>

        <div
          v-if="configuration.status === 'active'"
          class="config-message config-message-active"
        >
          <Icon name="lucide:circle-check" />
          Platform PayWay is active. Owners can purchase subscriptions with
          KHQR and their plans activate after payment confirmation.
        </div>
        <div v-else class="config-message config-message-warning">
          <Icon name="lucide:triangle-exclamation-point" />
          Credentials are saved but not verified. Activate them to enable
          subscription payments. Owner subscription checkout stays unavailable
          until this configuration is active.
        </div>

        <div class="config-actions">
          <button
            v-if="configuration.status === 'disabled'"
            type="button"
            class="admin-primary"
            :disabled="busy"
            @click="activateConfiguration"
          >
            {{ activating ? 'Verifying with ABA PayWay...' : 'Verify & activate' }}
          </button>

          <button
            v-else
            type="button"
            class="admin-secondary"
            :disabled="busy"
            @click="deactivateConfiguration"
          >
            {{ deactivating ? 'Deactivating...' : 'Deactivate' }}
          </button>

          <button
            type="button"
            class="admin-secondary"
            :disabled="busy"
            @click="startEditing"
          >
            <Icon name="lucide:pencil" />
            Update credentials
          </button>
        </div>
      </section>

      <section v-else class="config-card">
        <div class="config-heading">
          <div class="config-heading-left">
            <span class="config-icon"><Icon name="lucide:credit-card" /></span>
            <div>
              <h2>
                {{ configuration ? 'Update PayWay credentials' : `Add ${environmentLabel} PayWay credentials` }}
              </h2>
              <p>Merchant ID and API Key from your ABA PayWay account.</p>
            </div>
          </div>
        </div>

        <div class="credential-note">
          <Icon name="lucide:lock-keyhole" />
          API keys are encrypted before storage and never returned to the
          browser. Saving credentials leaves the integration disabled until
          you verify and activate them.
        </div>

        <form class="config-form" @submit.prevent="saveConfiguration">
          <label class="form-field">
            <span>PayWay Merchant ID</span>
            <input
              v-model="form.merchantId"
              type="text"
              maxlength="30"
              placeholder="Enter Merchant ID"
              required
              :disabled="saving"
            >
          </label>

          <label class="form-field">
            <span>PayWay API Key</span>
            <input
              v-model="form.apiKey"
              type="password"
              maxlength="500"
              placeholder="Enter API Key"
              autocomplete="new-password"
              autocapitalize="off"
              spellcheck="false"
              required
              :disabled="saving"
            >
          </label>

          <div class="form-actions">
            <button type="submit" class="admin-primary" :disabled="saving">
              {{ saving ? 'Saving...' : 'Save credentials' }}
            </button>
            <button
              v-if="configuration"
              type="button"
              class="admin-secondary"
              :disabled="saving"
              @click="cancelEditing"
            >
              Cancel
            </button>
          </div>
        </form>
      </section>

      <section class="integration-help">
        <h2>How subscription payments work</h2>
        <div class="help-grid">
          <div>
            <span>1</span>
            <p>Owner opens Subscription from the business app and picks an active plan.</p>
          </div>
          <div>
            <span>2</span>
            <p>BizzFlow creates a KHQR checkout using this platform PayWay account.</p>
          </div>
          <div>
            <span>3</span>
            <p>After PayWay confirms the payment, the owner's subscription and module access update automatically.</p>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped lang="scss">
.superadmin-view {
  width: 100%;
  max-width: 1300px;
  margin: 0 auto;
}

.admin-page-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 18px;

  h1 {
    margin: 5px 0 6px;
    color: #172033;
    font-size: clamp(25px, 2.7vw, 31px);
    font-weight: 760;
    letter-spacing: -0.8px;
  }

  p {
    max-width: 700px;
    margin: 0;
    color: #667085;
    font-size: 13px;
    line-height: 1.6;
  }
}

.eyebrow {
  display: block;
  color: #3156a3;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.environment-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid #e2e8f2;
  border-radius: 8px;
  background: #fff;
  color: #667085;
  font-size: 10px;
  font-weight: 650;
  white-space: nowrap;

  > .iconify {
    color: #3156a3;
    font-size: 13px;
  }
}

.platform-note {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 12px 13px;
  margin-bottom: 13px;
  border: 1px solid #dce6f9;
  border-radius: 10px;
  background: #f7faff;

  strong {
    color: #3156a3;
    font-size: 11px;
    font-weight: 700;
  }

  p {
    margin: 3px 0 0;
    color: #667085;
    font-size: 10px;
    line-height: 1.55;
  }
}

.platform-note-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 29px;
  height: 29px;
  border-radius: 7px;
  background: #e8f0ff;
  color: #3156a3;
  font-size: 15px;
}

.environment-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  padding: 11px 12px;
  margin-bottom: 13px;
  border: 1px solid #e8ecf2;
  border-radius: 10px;
  background: #fff;

  label {
    color: #667085;
    font-size: 10px;
    font-weight: 650;
  }

  select {
    height: 32px;
    padding: 0 9px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 10px;
    outline: none;
  }
}

.admin-alert {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 9px;
  font-size: 11px;
  line-height: 1.5;

  > button {
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 17px;
    line-height: 1;
  }
}

.admin-alert-message {
  flex: 1;
}

.alert-success {
  border: 1px solid #b7ebcd;
  background: #ecfdf3;
  color: #027a48;
}

.alert-error {
  border: 1px solid #fecdca;
  background: #fef3f2;
  color: #b42318;
}

.admin-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 260px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  color: #667085;
  font-size: 11px;
}

.admin-spinner {
  width: 27px;
  height: 27px;
  border: 3px solid #e5eaf1;
  border-top-color: #3156a3;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.config-card {
  padding: 19px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 6px 20px -18px rgb(16 24 40 / 28%);
}

.config-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 15px;
}

.config-heading-left {
  display: flex;
  align-items: center;
  gap: 9px;

  h2 {
    margin: 0;
    color: #172033;
    font-size: 17px;
    font-weight: 720;
  }

  p {
    margin: 3px 0 0;
    color: #98a2b3;
    font-size: 10px;
  }
}

.config-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 35px;
  height: 35px;
  border-radius: 9px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 17px;
}

.config-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 4px 8px;
  border-radius: 20px;
  font-size: 9px;
  font-weight: 700;

  > span {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
  }
}

.status-active { background: #ecfdf3; color: #027a48; }
.status-disabled { background: #f2f4f7; color: #667085; }

.config-details {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 0 0 15px;
  padding: 12px 0;
  border-top: 1px solid #eef0f4;
  border-bottom: 1px solid #eef0f4;

  dt {
    color: #98a2b3;
    font-size: 9px;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  dd {
    margin: 4px 0 0;
    color: #344054;
    font-size: 11px;
    font-weight: 650;
    word-break: break-word;
  }
}

.config-message {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 9px 10px;
  border-radius: 8px;
  font-size: 10px;
  line-height: 1.55;

  > .iconify {
    flex: none;
    margin-top: 1px;
    font-size: 13px;
  }
}

.config-message-active {
  border: 1px solid #b7ebcd;
  background: #ecfdf3;
  color: #027a48;
}

.config-message-warning {
  border: 1px solid #fedf89;
  background: #fffcf5;
  color: #93370d;
}

.config-actions,
.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.admin-primary,
.admin-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 35px;
  padding: 0 13px;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 700;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
}

.admin-primary {
  border: 1px solid #3156a3;
  background: #3156a3;
  color: #fff;

  &:hover:not(:disabled) {
    background: #274886;
  }
}

.admin-secondary {
  border: 1px solid #d9dee9;
  background: #fff;
  color: #475467;

  &:hover:not(:disabled) {
    background: #f8fafc;
  }
}

.credential-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-bottom: 14px;
  padding: 9px 10px;
  border: 1px solid #e4e9f1;
  border-radius: 8px;
  background: #f8fafc;
  color: #667085;
  font-size: 10px;
  line-height: 1.55;

  > .iconify {
    flex: none;
    margin-top: 1px;
    color: #3156a3;
    font-size: 13px;
  }
}

.config-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 5px;

  > span {
    color: #475467;
    font-size: 10px;
    font-weight: 650;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    height: 38px;
    padding: 0 10px;
    border: 1px solid #e3e6ee;
    border-radius: 8px;
    background: #fbfcfe;
    color: #344054;
    font: inherit;
    font-size: 11px;
    outline: none;

    &:focus {
      border-color: #8da5db;
      background: #fff;
      box-shadow: 0 0 0 3px rgb(49 86 163 / 10%);
    }

    &:disabled {
      opacity: 0.65;
    }
  }
}

.integration-help {
  margin-top: 16px;
  padding: 17px 19px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;

  h2 {
    margin: 0 0 10px;
    color: #172033;
    font-size: 15px;
    font-weight: 720;
  }
}

.help-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 15px;

  > div {
    display: flex;
    align-items: flex-start;
    gap: 7px;
  }

  span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 6px;
    background: #eef4ff;
    color: #3156a3;
    font-size: 10px;
    font-weight: 750;
  }

  p {
    margin: 2px 0 0;
    color: #667085;
    font-size: 10px;
    line-height: 1.55;
  }
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 950px) {
  .config-details,
  .help-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .admin-page-heading {
    flex-direction: column;
  }

  .config-details,
  .help-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
