<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import useSuperAdminRegistrationService from '~/services/superadmin/superadmin-registration.service'
import BasePagination from '@components/data-table/BasePagination.vue'
import RegistrationReviewDialog from '@components/registration/RegistrationReviewDialog.vue'
import type {
  RegistrationRequestItem,
  RegistrationRequestStatus,
  RegistrationRequestType,
} from '~/types/registration'
import { getApiErrorMessage } from '@utils/api-error'

type StatusFilter = RegistrationRequestStatus | 'all'
type TypeFilter = RegistrationRequestType | 'all'

const service = useSuperAdminRegistrationService()

const requests = ref<RegistrationRequestItem[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(10)
const status = ref<StatusFilter>('pending_approval')
const type = ref<TypeFilter>('all')
const search = ref('')

const loading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
const reviewMode = ref<'approve' | 'reject' | null>(null)
const reviewTarget = ref<RegistrationRequestItem | null>(null)
const reviewProcessing = ref(false)
const reviewError = ref('')

let searchTimer: ReturnType<typeof setTimeout> | undefined

const statusOptions: Array<{ value: StatusFilter; label: string }> = [
  { value: 'pending_approval', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
]

const typeOptions: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'All request types' },
  { value: 'new_business', label: 'New businesses' },
  { value: 'staff_join', label: 'Staff joins' },
]

const statusLabels: Record<RegistrationRequestStatus, string> = {
  pending_email: 'Awaiting email verification',
  pending_approval: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
}

function fullName(item: RegistrationRequestItem) {
  return `${item.firstName} ${item.lastName}`.trim() || item.email
}

function formatDateTime(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function requestLabel(item: RegistrationRequestItem) {
  return item.requestType === 'new_business'
    ? 'New business application'
    : 'Staff join request'
}

async function loadRequests() {
  loading.value = true
  errorMessage.value = ''

  try {
    const result = await service.getRequests({
      status: status.value,
      requestType: type.value,
      search: search.value.trim(),
      page: page.value,
      limit: limit.value,
    })

    requests.value = result.items
    total.value = result.pagination.total
  } catch (error) {
    requests.value = []
    total.value = 0
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load registration requests.',
    )
  } finally {
    loading.value = false
  }
}

function changeStatus(value: StatusFilter) {
  if (status.value === value) return
  status.value = value
  page.value = 1
}

function openReview(mode: 'approve' | 'reject', item: RegistrationRequestItem) {
  if (
    mode === 'approve' &&
    item.requestType === 'staff_join' &&
    !item.requestedRole
  ) {
    errorMessage.value =
      'This staff request has no active requested role. Please ask the business owner to assign a role.'
    return
  }

  errorMessage.value = ''
  reviewError.value = ''
  reviewTarget.value = item
  reviewMode.value = mode
}

function closeReview() {
  if (reviewProcessing.value) return
  reviewMode.value = null
  reviewTarget.value = null
  reviewError.value = ''
}

async function confirmReview(payload: { reason?: string }) {
  if (!reviewTarget.value || !reviewMode.value || reviewProcessing.value) return

  const item = reviewTarget.value
  const mode = reviewMode.value
  const label = fullName(item)

  reviewProcessing.value = true
  reviewError.value = ''
  errorMessage.value = ''
  successMessage.value = ''

  try {
    if (mode === 'approve') {
      const result = await service.approveRequest(
        item.id,
        item.requestType === 'staff_join'
          ? item.requestedRole?.id
          : undefined,
      )

      successMessage.value = result.emailSent
        ? `${label} was approved. The approval email has been sent.`
        : `${label} was approved, but the approval email could not be sent.`
      await loadRequests()
    } else {
      await service.rejectRequest(item.id, payload.reason)
      successMessage.value = `${label} was rejected. The applicant has been notified.`
      await loadRequests()
    }

    reviewMode.value = null
    reviewTarget.value = null
    reviewError.value = ''
  } catch (error) {
    reviewError.value = getApiErrorMessage(
      error,
      mode === 'approve'
        ? 'Unable to approve this registration request.'
        : 'Unable to reject this registration request.',
    )
  } finally {
    reviewProcessing.value = false
  }
}

watch([status, type, page, limit], () => {
  void loadRequests()
})

watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    void loadRequests()
  }, 350)
})

onMounted(loadRequests)

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <div class="superadmin-view registration-queue">
    <header class="admin-page-heading">
      <div>
        <span class="eyebrow">Platform onboarding</span>
        <h1>Registration Requests</h1>
        <p>
          Review new business applications and staff join requests. Accounts
          become active only after approval.
        </p>
      </div>
    </header>

    <div v-if="successMessage" class="queue-alert alert-success" role="status">
      <Icon name="lucide:circle-check" />
      <span>{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="successMessage = ''">×</button>
    </div>

    <div v-if="errorMessage" class="queue-alert alert-error" role="alert">
      <Icon name="lucide:triangle-exclamation-point" />
      <span>{{ errorMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="errorMessage = ''">×</button>
    </div>

    <section class="queue-filters">
      <div class="queue-tabs" role="tablist" aria-label="Registration status">
        <button
          v-for="option in statusOptions"
          :key="option.value"
          type="button"
          :class="{ active: status === option.value }"
          role="tab"
          :aria-selected="status === option.value"
          @click="changeStatus(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="queue-filter-fields">
        <select v-model="type" aria-label="Request type">
          <option v-for="option in typeOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>

        <div class="queue-search">
          <Icon name="lucide:search" />
          <input
            v-model="search"
            type="search"
            placeholder="Search name, email, or business..."
            aria-label="Search registration requests"
          >
        </div>
      </div>
    </section>

    <section class="queue-panel">
      <div v-if="loading" class="queue-state" role="status">
        <Icon name="lucide:loader-circle" class="spinning" />
        <p>Loading registration requests...</p>
      </div>

      <div v-else-if="!requests.length" class="queue-state">
        <span class="queue-state-icon"><Icon name="lucide:user-check" /></span>
        <h2>No registration requests here</h2>
        <p v-if="status === 'pending_approval'">The approval queue is clear.</p>
        <p v-else>No requests match these filters.</p>
      </div>

      <div v-else class="queue-list">
        <article v-for="item in requests" :key="item.id" class="queue-card">
          <div class="queue-avatar">
            {{ (item.firstName.charAt(0) + item.lastName.charAt(0)).toUpperCase() || '?' }}
          </div>

          <div class="queue-card-body">
            <div class="queue-card-head">
              <div>
                <span class="queue-type">{{ requestLabel(item) }}</span>
                <h2>{{ fullName(item) }}</h2>
                <a :href="`mailto:${item.email}`">{{ item.email }}</a>
              </div>
              <span class="queue-status" :class="`status-${item.status}`">
                {{ statusLabels[item.status] }}
              </span>
            </div>

            <div class="queue-details">
              <span v-if="item.requestType === 'new_business'">
                <Icon name="lucide:building" />
                Business: <strong>{{ item.businessName || 'Not specified' }}</strong>
              </span>
              <span v-else>
                <Icon name="lucide:building" />
                Joining: <strong>{{ item.business?.name || item.businessName || 'Unknown business' }}</strong>
              </span>
              <span v-if="item.requestedRole">
                <Icon name="lucide:briefcase-business" />
                Requested role: <strong>{{ item.requestedRole.name }}</strong>
              </span>
              <span>
                <Icon name="lucide:clock-3" />
                Submitted {{ formatDateTime(item.createdAt) }}
              </span>
            </div>

            <p v-if="item.reviewedAt" class="queue-review-note">
              Reviewed by {{ item.reviewedByType === 'owner' ? 'owner' : 'Super Admin' }} on
              {{ formatDateTime(item.reviewedAt) }}
              <template v-if="item.rejectionReason"> · {{ item.rejectionReason }}</template>
            </p>
          </div>

          <div v-if="item.status === 'pending_approval'" class="queue-actions">
            <button
              type="button"
              class="queue-primary"
              @click="openReview('approve', item)"
            >
              Approve
            </button>
            <button
              type="button"
              class="queue-secondary"
              @click="openReview('reject', item)"
            >
              Reject
            </button>
          </div>
        </article>
      </div>

      <BasePagination
        v-if="!loading && total > 0"
        v-model:page="page"
        v-model:page-size="limit"
        :total-items="total"
      />
    </section>

    <RegistrationReviewDialog
      :model-value="reviewMode !== null"
      :mode="reviewMode ?? 'approve'"
      :request="reviewTarget"
      :role-name="reviewTarget?.requestedRole?.name ?? null"
      :processing="reviewProcessing"
      :error-message="reviewError"
      @update:model-value="closeReview"
      @confirm="confirmReview"
    />
  </div>
</template>

<style scoped lang="scss">
.registration-queue {
  width: 100%;
  max-width: 1350px;
  margin: 0 auto;
}

.admin-page-heading {
  margin-bottom: 18px;

  h1 {
    margin: 5px 0 6px;
    color: #172033;
    font-size: clamp(25px, 2.7vw, 31px);
    font-weight: 760;
    letter-spacing: -0.8px;
  }

  p {
    max-width: 720px;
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

.queue-alert {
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

.queue-alert > span {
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

.queue-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px;
  margin-bottom: 13px;
  border: 1px solid #e8ecf2;
  border-radius: 11px;
  background: #fff;
}

.queue-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border-radius: 9px;
  background: #f4f6fa;

  button {
    padding: 8px 13px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: #667085;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
    cursor: pointer;

    &.active {
      background: #3156a3;
      color: #fff;
    }
  }
}

.queue-filter-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.queue-filter-fields select {
  height: 36px;
  padding: 0 9px;
  border: 1px solid #e3e6ee;
  border-radius: 8px;
  background: #fbfcfe;
  color: #344054;
  font: inherit;
  font-size: 11px;
}

.queue-search {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 240px;
  padding: 0 10px;
  border: 1px solid #e3e6ee;
  border-radius: 8px;
  background: #fbfcfe;
  color: #98a2b3;

  input {
    width: 100%;
    height: 34px;
    padding: 0;
    border: 0;
    background: transparent;
    outline: none;
    font: inherit;
    font-size: 11px;
  }
}

.queue-panel {
  padding: 18px;
  border: 1px solid #e8ecf2;
  border-radius: 14px;
  background: #fff;
}

.queue-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 240px;
  color: #667085;
  font-size: 12px;
  text-align: center;

  > .iconify {
    font-size: 25px;
    color: #3156a3;
  }

  h2 {
    margin: 3px 0 0;
    color: #172033;
    font-size: 17px;
  }

  p {
    margin: 0;
  }
}

.queue-state-icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 13px;
  background: #eef4ff;
  color: #3156a3;
  font-size: 23px;
}

.queue-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.queue-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px;
  padding: 15px;
  border: 1px solid #e8ecf2;
  border-radius: 12px;
  background: #fff;
}

.queue-avatar {
  display: grid;
  place-items: center;
  width: 39px;
  height: 39px;
  border-radius: 50%;
  background: #e8efff;
  color: #3156a3;
  font-size: 12px;
  font-weight: 700;
}

.queue-card-body {
  min-width: 0;
}

.queue-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;

  h2 {
    margin: 3px 0 0;
    color: #172033;
    font-size: 15px;
    font-weight: 700;
  }

  a {
    display: block;
    margin-top: 2px;
    color: #7b8499;
    font-size: 11px;
  }
}

.queue-type {
  color: #3156a3;
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.queue-status {
  display: inline-flex;
  padding: 4px 8px;
  border-radius: 999px;
  background: #fff7e6;
  color: #9a6700;
  font-size: 9px;
  font-weight: 750;

  &.status-approved {
    background: #ecfdf3;
    color: #027a48;
  }

  &.status-rejected {
    background: #fef3f2;
    color: #b42318;
  }
}

.queue-details {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 14px;
  margin-top: 8px;
  color: #667085;
  font-size: 11px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  > span > .iconify {
    color: #3156a3;
    font-size: 13px;
  }

  strong {
    color: #344054;
  }
}

.queue-review-note {
  margin: 7px 0 0;
  color: #98a2b3;
  font-size: 10px;
}

.queue-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 105px;
}

.queue-primary,
.queue-secondary {
  min-height: 34px;
  padding: 0 12px;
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

.queue-primary {
  border: 1px solid #3156a3;
  background: #3156a3;
  color: #fff;
}

.queue-secondary {
  border: 1px solid #e0e5ed;
  background: #fff;
  color: #b42318;
}

.spinning {
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 900px) {
  .queue-card {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .queue-actions {
    grid-column: 1 / -1;
    flex-direction: row;
    width: 100%;
  }

  .queue-actions button {
    flex: 1;
  }
}

@media (max-width: 600px) {
  .queue-search {
    min-width: 0;
    width: 100%;
  }

  .queue-filter-fields {
    width: 100%;
  }

  .queue-filter-fields select {
    flex: 1;
  }
}
</style>
