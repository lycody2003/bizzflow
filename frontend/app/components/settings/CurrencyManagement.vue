<script setup lang="ts">
import {
  computed,
  onMounted,
  ref,
} from 'vue'

import type {
  CurrencySettings,
  ExchangeRate,
} from '@app-types/currency'

import BasePagination from '@components/data-table/BasePagination.vue'

const { $currencyService } = useNuxtApp()

const settings = ref<CurrencySettings | null>(null)
const currentRate = ref<ExchangeRate | null>(null)
const rates = ref<ExchangeRate[]>([])

const loading = ref(false)
const savingSettings = ref(false)
const savingRate = ref(false)

const error = ref<string | null>(null)
const successMessage = ref<string | null>(null)
const currentRateError = ref<string | null>(null)

const timezone = ref('Asia/Phnom_Penh')

const rateInput = ref('')
const effectiveAtInput = ref('')
const noteInput = ref('')

const currentPage = ref(1)
const pageSize = ref(10)
const totalItems = ref(0)

const pagination = computed(() => ({
  currentPage: currentPage.value,
  limit: pageSize.value,
  totalItems: totalItems.value,
  totalPages: Math.ceil(totalItems.value / pageSize.value),
}))

function formatRate(rate: string): string {
  const value = Number(rate)

  if (!Number.isFinite(value)) {
    return rate
  }

  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 4,
  }).format(value)
}

function formatDate(date: string): string {
  const value = new Date(date)

  if (!Number.isFinite(value.getTime())) {
    return date
  }

  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: settings.value?.timezone ?? 'Asia/Phnom_Penh',
  }).format(value)
}

async function loadSettings(): Promise<void> {
  const result = await $currencyService.getSettings()

  settings.value = result
  timezone.value = result.timezone
}

async function loadCurrentRate(): Promise<void> {
  currentRateError.value = null
  currentRate.value = null

  try {
    currentRate.value = await $currencyService.getCurrentExchangeRate()
  } catch (err) {
    currentRateError.value = err instanceof Error
      ? err.message
      : 'No current exchange rate is available.'
  }
}

async function loadHistory(): Promise<void> {
  const result = await $currencyService.getExchangeRates({
    page: currentPage.value,
    limit: pageSize.value,
  })

  rates.value = result.items
  totalItems.value = result.pagination.totalItems
}

async function loadData(): Promise<void> {
  loading.value = true
  error.value = null

  try {
    await loadSettings()
    await Promise.all([
      loadCurrentRate(),
      loadHistory(),
    ])
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to load currency management data.'
  } finally {
    loading.value = false
  }
}

async function handleSaveSettings(): Promise<void> {
  if (savingSettings.value) return

  const normalizedTimezone = timezone.value.trim()

  if (!normalizedTimezone) {
    error.value = 'Timezone is required.'
    return
  }

  savingSettings.value = true
  error.value = null
  successMessage.value = null

  try {
    settings.value = await $currencyService.updateSettings({
      timezone: normalizedTimezone,
    })

    timezone.value = settings.value.timezone
    successMessage.value = 'Currency settings updated successfully.'
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to update currency settings.'
  } finally {
    savingSettings.value = false
  }
}

async function handleCreateRate(): Promise<void> {
  if (savingRate.value) return

  const rawRateInput = String(rateInput.value ?? '').trim()
  const normalizedRate = Number(rawRateInput)

  if (!rawRateInput || !Number.isFinite(normalizedRate) || normalizedRate <= 0) {
    error.value = 'Enter a valid positive exchange rate.'
    return
  }

  if (!effectiveAtInput.value) {
    error.value = 'Effective date and time are required.'
    return
  }

  const effectiveAtDate = new Date(effectiveAtInput.value)

  if (!Number.isFinite(effectiveAtDate.getTime())) {
    error.value = 'Enter a valid effective date and time.'
    return
  }

  if (noteInput.value.length > 500) {
    error.value = 'Note cannot exceed 500 characters.'
    return
  }

  savingRate.value = true
  error.value = null
  successMessage.value = null

  try {
    await $currencyService.createExchangeRate({
      rate: normalizedRate,
      effectiveAt: effectiveAtDate.toISOString(),
      ...(noteInput.value.trim()
        ? { note: noteInput.value.trim() }
        : {}),
    })

    rateInput.value = ''
    effectiveAtInput.value = ''
    noteInput.value = ''

    currentPage.value = 1

    successMessage.value = 'Exchange rate created successfully.'

    await Promise.all([
      loadCurrentRate(),
      loadHistory(),
    ])
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to create exchange rate.'
  } finally {
    savingRate.value = false
  }
}

function handlePageChange(page: number): void {
  currentPage.value = page
  void loadHistoryWithErrorHandling()
}

function handlePageSizeChange(size: number): void {
  pageSize.value = size
  currentPage.value = 1
  void loadHistoryWithErrorHandling()
}

async function loadHistoryWithErrorHandling(): Promise<void> {
  loading.value = true
  error.value = null

  try {
    await loadHistory()
  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to load exchange rate history.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadData()
})
</script>

<template>
  <section class="currency-management">
    <div class="currency-header">
      <div>
        <h3>Currency Management</h3>
        <p>Manage your business currency settings and exchange rates.</p>
      </div>
    </div>

    <div v-if="successMessage" class="currency-message success-message">
      {{ successMessage }}
    </div>

    <div v-if="error" class="currency-message error-message" role="alert">
      {{ error }}
    </div>

    <div v-if="loading && !settings" class="currency-state">
      Loading currency information...
    </div>

    <template v-else-if="settings">
      <section class="currency-section">
        <div class="section-header">
          <div>
            <h4>Currency Settings</h4>
            <p>Configure your currency display timezone.</p>
          </div>
        </div>

        <div class="settings-grid">
          <div class="setting-item">
            <span class="setting-label">Base Currency</span>
            <strong>USD - US Dollar</strong>
          </div>

          <div class="setting-item">
            <span class="setting-label">Supported Currencies</span>
            <strong>USD, KHR</strong>
          </div>

          <div class="setting-item">
            <span class="setting-label">KHR Rounding</span>
            <strong>Nearest integer</strong>
          </div>

          <label class="form-field">
            <span>Timezone</span>
            <input
              v-model="timezone"
              type="text"
              maxlength="100"
              :disabled="savingSettings"
              placeholder="Asia/Phnom_Penh"
            />
          </label>
        </div>

        <div class="section-actions">
          <button
            type="button"
            class="primary-button"
            :disabled="savingSettings"
            @click="handleSaveSettings"
          >
            {{ savingSettings ? 'Saving...' : 'Save Settings' }}
          </button>
        </div>
      </section>

      <section class="currency-section current-rate-section">
        <div class="section-header">
          <div>
            <h4>Current Exchange Rate</h4>
            <p>Latest effective USD to KHR exchange rate.</p>
          </div>
        </div>

        <div v-if="currentRate" class="current-rate-card">
          <div class="rate-display">
            <span class="rate-label">1 USD</span>
            <span class="rate-value">
              {{ formatRate(currentRate.rate) }} KHR
            </span>
          </div>

          <div class="rate-meta">
            <span>Effective: {{ formatDate(currentRate.effectiveAt) }}</span>
            <span v-if="currentRate.note">
              Note: {{ currentRate.note }}
            </span>
          </div>
        </div>

        <div v-else class="rate-unavailable">
          {{ currentRateError || 'No exchange rate has been configured.' }}
        </div>
      </section>

      <section class="currency-section">
        <div class="section-header">
          <div>
            <h4>Add Exchange Rate</h4>
            <p>Set a new USD to KHR exchange rate.</p>
          </div>
        </div>

        <form class="rate-form" @submit.prevent="handleCreateRate">
          <div class="rate-form-grid">
            <label class="form-field">
              <span>Exchange Rate (1 USD = KHR)</span>
              <input
                v-model="rateInput"
                type="number"
                min="0"
                step="any"
                required
                :disabled="savingRate"
                placeholder="e.g. 4100"
              />
            </label>

            <label class="form-field">
              <span>Effective Date & Time</span>
              <input
                v-model="effectiveAtInput"
                type="datetime-local"
                required
                :disabled="savingRate"
              />
            </label>

            <label class="form-field note-field">
              <span>Note (Optional)</span>
              <input
                v-model="noteInput"
                type="text"
                maxlength="500"
                :disabled="savingRate"
                placeholder="Reason or reference..."
              />
            </label>
          </div>

          <div class="section-actions">
            <button
              type="submit"
              class="primary-button"
              :disabled="savingRate"
            >
              {{ savingRate ? 'Saving...' : 'Add Exchange Rate' }}
            </button>
          </div>
        </form>
      </section>

      <section class="currency-section">
        <div class="section-header">
          <div>
            <h4>Exchange Rate History</h4>
            <p>Historical exchange rates recorded for this business.</p>
          </div>
        </div>

        <div v-if="loading" class="currency-state">
          Loading exchange rate history...
        </div>

        <div v-else-if="rates.length === 0" class="currency-state">
          <strong>No exchange rates found</strong>
          <p>Add your first exchange rate above.</p>
        </div>

        <div v-else class="rates-table-wrapper">
          <table class="rates-table">
            <thead>
              <tr>
                <th>Rate</th>
                <th>Effective Date</th>
                <th>Provider</th>
                <th>Note</th>
                <th>Created</th>
              </tr>
            </thead>

            <tbody>
              <tr
                v-for="rate in rates"
                :key="rate.id"
              >
                <td>
                  <strong>{{ formatRate(rate.rate) }}</strong>
                  <span class="rate-currency">KHR / USD</span>
                </td>
                <td>{{ formatDate(rate.effectiveAt) }}</td>
                <td>{{ rate.provider }}</td>
                <td>{{ rate.note || '-' }}</td>
                <td>{{ formatDate(rate.createdAt) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <BasePagination
          v-if="!loading && totalItems > 0"
          :page="pagination.currentPage"
          :page-size="pagination.limit"
          :total-items="pagination.totalItems"
          @update:page="handlePageChange"
          @update:page-size="handlePageSizeChange"
        />
      </section>
    </template>
  </section>
</template>

<style lang="scss" scoped>
.currency-management {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.currency-header,
.section-header,
.section-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.currency-header h3 {
  margin: 0;
  color: #111827;
  font-size: 14px;
  font-weight: 600;
}

.currency-header p,
.section-header p {
  margin: 5px 0 0;
  color: #737373;
  font-size: 12px;
}

.currency-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.section-header h4 {
  margin: 0;
  color: #111827;
  font-size: 14px;
  font-weight: 600;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.setting-item {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  background: #f9fafb;
}

.setting-label,
.form-field span {
  color: #374151;
  font-size: 12px;
  font-weight: 500;
}

.setting-item strong {
  color: #111827;
  font-size: 13px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.form-field input {
  width: 100%;
  min-height: 38px;
  padding: 9px 12px;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  background: #fff;
  color: #111827;
  font-size: 12px;
  box-sizing: border-box;

  &:disabled {
    opacity: 0.6;
  }
}

.rate-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.rate-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.note-field {
  grid-column: 1 / -1;
}

.current-rate-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid #cbd9ff;
  border-radius: 8px;
  background: #eff6ff;
}

.rate-display {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rate-label {
  color: #1c43d6;
  font-size: 13px;
}

.rate-value {
  color: #1c43d6;
  font-size: 28px;
  font-weight: 700;
}

.rate-meta {
  display: flex;
  flex-direction: column;
  gap: 5px;
  color: #4b5563;
  font-size: 12px;
}

.rate-unavailable {
  padding: 16px;
  border: 1px dashed #d1d5db;
  border-radius: 8px;
  color: #6b7280;
  font-size: 12px;
}

.primary-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 9px 14px;
  border: 1px solid #2f5bff;
  border-radius: 6px;
  background: #2f5bff;
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.currency-message {
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 12px;
}

.success-message {
  background: #f0fdf4;
  color: #15803d;
}

.error-message {
  background: #fef2f2;
  color: #b91c1c;
}

.currency-state {
  padding: 24px;
  color: #6b7280;
  text-align: center;
  font-size: 12px;
}

.currency-state p {
  margin: 8px 0 0;
}

.rates-table-wrapper {
  width: 100%;
  overflow-x: auto;
}

.rates-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;

  th,
  td {
    padding: 12px;
    border-bottom: 1px solid #e5e7eb;
    text-align: left;
    white-space: nowrap;
  }

  th {
    color: #6b7280;
    background: #f9fafb;
    font-weight: 500;
  }

  td {
    color: #374151;
  }
}

.rate-currency {
  display: block;
  margin-top: 4px;
  color: #6b7280;
  font-size: 11px;
}

@media (max-width: 768px) {
  .settings-grid,
  .rate-form-grid {
    grid-template-columns: 1fr;
  }

  .note-field {
    grid-column: auto;
  }

  .currency-section {
    padding: 16px;
  }

  .rate-value {
    font-size: 24px;
  }
}
</style>
