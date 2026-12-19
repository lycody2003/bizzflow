<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import useAuthStore from '@stores/auth.store'
import useBusiness from '~/composables/useBusiness'
import useRegistrationRequestService from '~/services/registration/registration-request.service'
import BasePagination from '@components/data-table/BasePagination.vue'
import RegistrationReviewDialog from '@components/registration/RegistrationReviewDialog.vue'
import type { BusinessRole } from '~/types/role'
import type {
  RegistrationRequestItem,
  RegistrationRequestStatus,
} from '~/types/registration'
import { getApiErrorMessage } from '@utils/api-error'

type RequestFilter = RegistrationRequestStatus | 'all'

const authStore = useAuthStore()
const { business, loadBusiness } = useBusiness()
const { $roleService } = useNuxtApp()
const requestService = useRegistrationRequestService()
const requestUrl = useRequestURL()

const requests = ref<RegistrationRequestItem[]>([])
const roles = ref<BusinessRole[]>([])
const total = ref(0)
const page = ref(1)
const limit = ref(10)
const status = ref<RequestFilter>('pending_approval')
const search = ref('')

const loading = ref(true)
const loadingRoles = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
const copied = ref(false)
const roleSelection = reactive<Record<string, string>>({})
const reviewMode = ref<'approve' | 'reject' | null>(null)
const reviewTarget = ref<RegistrationRequestItem | null>(null)
const reviewProcessing = ref(false)
const reviewError = ref('')

let searchTimer: ReturnType<typeof setTimeout> | undefined
let copiedTimer: ReturnType<typeof setTimeout> | undefined

const businessId = computed(
  () => business.value?.id || authStore.user.value?.businessId || '',
)

const inviteLink = computed(() => {
  if (!businessId.value) return ''
  return `${requestUrl.origin}/auth/register?businessId=${encodeURIComponent(businessId.value)}`
})

const activeRoles = computed(() =>
  roles.value.filter(role => role.isActive),
)

const reviewRoleName = computed(() => {
  if (
    reviewMode.value !== 'approve' ||
    !reviewTarget.value ||
    reviewTarget.value.requestType !== 'staff_join'
  ) {
    return null
  }

  const selectedRoleId = roleSelection[reviewTarget.value.id]
  return (
    activeRoles.value.find(role => role.id === selectedRoleId)?.name ||
    reviewTarget.value.requestedRole?.name ||
    null
  )
})

const statusOptions: Array<{ value: RequestFilter; label: string }> = [
  { value: 'pending_approval', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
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

function initials(item: RegistrationRequestItem) {
  const first = item.firstName?.charAt(0) || ''
  const last = item.lastName?.charAt(0) || ''
  return `${first}${last}`.toUpperCase() || '?'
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

function roleDefault(item: RegistrationRequestItem) {
  if (item.requestedRole && activeRoles.value.some(role => role.id === item.requestedRole?.id)) {
    return item.requestedRole.id
  }

  return activeRoles.value[0]?.id || ''
}

function setRole(item: RegistrationRequestItem) {
  if (!roleSelection[item.id]) {
    roleSelection[item.id] = roleDefault(item)
  }
}

async function loadRoles() {
  if (!businessId.value) return

  loadingRoles.value = true

  try {
    roles.value = await $roleService.getRoles(businessId.value, {
      status: 'all',
      search: '',
    })

    for (const item of requests.value) {
      setRole(item)
    }
  } catch (error) {
    errorMessage.value = getApiErrorMessage(
      error,
      'Unable to load staff roles for approval.',
    )
  } finally {
    loadingRoles.value = false
  }
}

async function loadRequests() {
  if (!businessId.value) {
    loading.value = false
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const result = await requestService.getRequests({
      status: status.value,
      search: search.value.trim(),
      page: page.value,
      limit: limit.value,
    })

    requests.value = result.items
    total.value = result.pagination.total

    for (const item of result.items) {
      setRole(item)
    }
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

async function refresh() {
  await Promise.all([loadRoles(), loadRequests()])
}

function changeStatus(value: RequestFilter) {
  if (status.value === value) return

  status.value = value
  page.value = 1
}

async function copyInviteLink() {
  if (!inviteLink.value) return

  try {
    await navigator.clipboard.writeText(inviteLink.value)
    copied.value = true

    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copied.value = false
    }, 2200)
  } catch {
    errorMessage.value =
      'Unable to copy the link automatically. Select and copy it manually.'
  }
}

function openReview(mode: 'approve' | 'reject', item: RegistrationRequestItem) {
  if (mode === 'approve') {
    if (!roleSelection[item.id]) {
      errorMessage.value = 'Select an active role before approving this staff request.'
      return
    }

    if (!activeRoles.value.length) {
      errorMessage.value = 'Create an active staff role before approving this request.'
      return
    }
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

  reviewProcessing.value = true
  reviewError.value = ''
  errorMessage.value = ''
  successMessage.value = ''

  try {
    if (mode === 'approve') {
      const roleId = roleSelection[item.id]
      if (!roleId) throw new Error('Select an active role before approving.')

      const result = await requestService.approveRequest(item.id, roleId)
      successMessage.value = result.emailSent
        ? `${fullName(item)} was approved. The approval email has been sent.`
        : `${fullName(item)} was approved, but the notification email could not be sent.`
      await Promise.all([loadRequests(), loadRoles()])
      try {
        await authStore.fetchCurrentUser()
      } catch {
        // The approval succeeded; access refreshes on the next page load.
      }
    } else {
      await requestService.rejectRequest(item.id, payload.reason)
      successMessage.value = `${fullName(item)} was rejected. A notification email has been sent.`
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

watch([status, page, limit], () => {
  void loadRequests()
})

watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    void loadRequests()
  }, 350)
})

onMounted(async () => {
  if (!businessId.value) {
    try {
      await loadBusiness()
    } catch {
      // loadRequests below will show the actionable error if the business is unavailable.
    }
  }

  await refresh()
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<template>
  <div class="approvals-view">
    <header class="page-header">
      <div>
        <span class="eyebrow">Team access</span>
        <h1>Staff access requests</h1>
        <p>
          Review people who registered with your staff invitation link before
          they can sign in.
        </p>
      </div>

      <button type="button" class="secondary-button" :disabled="loading" @click="refresh">
        <Icon name="lucide:refresh-cw" :class="{ spinning: loading }" />
        Refresh
      </button>
    </header>

    <div v-if="successMessage" class="success-message" role="status">
      <Icon name="lucide:circle-check" />
      <span>{{ successMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="successMessage = ''">×</button>
    </div>

    <div v-if="errorMessage" class="error-message" role="alert">
      <Icon name="lucide:triangle-exclamation-point" />
      <span>{{ errorMessage }}</span>
      <button type="button" aria-label="Dismiss" @click="errorMessage = ''">×</button>
    </div>

    <section class="invite-card">
      <div class="invite-copy">
        <span class="card-eyebrow">Staff invite link</span>
        <h2>Bring your team into BizzFlow</h2>
        <p>
          Share this link with a new team member. They verify their email with
          an OTP, then their request appears here for your approval.
        </p>
      </div>

      <div class="invite-actions">
        <code>{{ inviteLink || 'Loading your business link...' }}</code>
        <button
          type="button"
          class="primary-button"
          :disabled="!inviteLink"
          @click="copyInviteLink"
        >
          <Icon :name="copied ? 'lucide:check' : 'lucide:copy'" />
          {{ copied ? 'Copied' : 'Copy link' }}
        </button>
      </div>
    </section>

    <section class="requests-card">
      <div class="requests-toolbar">
        <div class="request-tabs" role="tablist" aria-label="Request status">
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

        <div class="requests-search">
          <Icon name="lucide:search" />
          <input
            v-model="search"
            type="search"
            placeholder="Search name or email..."
            aria-label="Search registration requests"
          >
        </div>
      </div>

      <div v-if="loading" class="request-state" role="status">
        <Icon name="lucide:loader-circle" class="spinning" />
        <p>Loading access requests...</p>
      </div>

      <div v-else-if="!requests.length" class="request-state">
        <span class="request-state-icon"><Icon name="lucide:user-check" /></span>
        <h3>No access requests here</h3>
        <p v-if="status === 'pending_approval'">
          You are all caught up. New staff requests will appear after their email is verified.
        </p>
        <p v-else>No requests match these filters.</p>
      </div>

      <div v-else class="request-list">
        <article v-for="item in requests" :key="item.id" class="request-card">
          <div class="request-avatar">{{ initials(item) }}</div>

          <div class="request-body">
            <div class="request-heading">
              <div>
                <h3>{{ fullName(item) }}</h3>
                <a :href="`mailto:${item.email}`">{{ item.email }}</a>
              </div>
              <span class="request-status" :class="`status-${item.status}`">
                {{ statusLabels[item.status] }}
              </span>
            </div>

            <div class="request-meta">
              <span>
                <Icon name="lucide:briefcase-business" />
                Requested role:
                <strong>{{ item.requestedRole?.name || 'Not specified' }}</strong>
              </span>
              <span>
                <Icon name="lucide:clock-3" />
                Submitted {{ formatDateTime(item.createdAt) }}
              </span>
            </div>

            <p v-if="item.reviewedAt" class="request-review-note">
              {{ item.reviewedByType === 'owner' ? 'Reviewed by owner' : 'Reviewed by Super Admin' }}
              on {{ formatDateTime(item.reviewedAt) }}
              <template v-if="item.rejectionReason">
                · {{ item.rejectionReason }}
              </template>
            </p>
          </div>

          <div v-if="item.status === 'pending_approval'" class="request-actions">
            <label class="role-select">
              <span>Assign role</span>
              <select
                v-model="roleSelection[item.id]"
                :disabled="loadingRoles || !activeRoles.length"
              >
                <option value="" disabled>Choose a role</option>
                <option v-for="role in activeRoles" :key="role.id" :value="role.id">
                  {{ role.name }}
                </option>
              </select>
            </label>

            <button
              type="button"
              class="primary-button"
              :disabled="!roleSelection[item.id] || !activeRoles.length"
              @click="openReview('approve', item)"
            >
              Approve
            </button>
            <button
              type="button"
              class="secondary-button reject-button"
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
      :role-name="reviewRoleName"
      :processing="reviewProcessing"
      :error-message="reviewError"
      @update:model-value="closeReview"
      @confirm="confirmReview"
    />
  </div>
</template>

<style scoped lang="scss">
.approvals-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.invite-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 26px;
  padding: 22px;
  border: 1px solid #dfe7f2;
  border-radius: 20px;
  background:
    radial-gradient(circle at 100% 0%, rgb(47 91 255 / 10%), transparent 32%),
    #fff;
  box-shadow: 0 24px 52px -34px rgb(15 32 60 / 36%);
}

.invite-copy {
  max-width: 600px;

  h2 {
    margin: 4px 0 6px;
    color: #0d1b2e;
    font-size: 20px;
    font-weight: 800;
    letter-spacing: -0.03em;
  }

  p {
    margin: 0;
    color: #6b7b91;
    font-size: 12px;
    line-height: 1.65;
  }
}

.invite-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  width: min(100%, 380px);
  flex: none;

  code {
    display: block;
    overflow: hidden;
    padding: 9px 11px;
    border: 1px solid #dce6f3;
    border-radius: 10px;
    background: #f7faff;
    color: #405575;
    font-size: 10px;
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.requests-card {
  padding: 18px;
  border: 1px solid #dfe7f2;
  border-radius: 20px;
  background: #fff;
  box-shadow: 0 24px 52px -34px rgb(15 32 60 / 36%);
}

.requests-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 15px;
}

.request-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background: #eef3fb;

  button {
    padding: 8px 13px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: #6a7a90;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;

    &.active {
      background: #2f5bff;
      color: #fff;
      box-shadow: 0 8px 16px -12px rgb(47 91 255 / 80%);
    }
  }
}

.requests-search {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: min(100%, 260px);
  padding: 0 11px;
  border: 1px solid #d8e2f0;
  border-radius: 12px;
  background: #fbfcff;
  color: #8b9ab0;

  input {
    width: 100%;
    height: 37px;
    padding: 0;
    border: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    font-size: 12px;
  }
}

.request-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 250px;
  padding: 24px;
  color: #7c8ba0;
  text-align: center;

  > .iconify {
    font-size: 27px;
    color: #2f5bff;
  }

  h3 {
    margin: 3px 0 0;
    color: #223550;
    font-size: 17px;
    font-weight: 750;
  }

  p {
    max-width: 460px;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
  }
}

.request-state-icon {
  display: grid;
  place-items: center;
  width: 50px;
  height: 50px;
  border-radius: 15px;
  background: #eef3ff;
  color: #2f5bff;
  font-size: 24px;
}

.request-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.request-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 12px;
  padding: 15px;
  border: 1px solid #e2e9f4;
  border-radius: 15px;
  background: #fff;
}

.request-avatar {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: linear-gradient(135deg, #dfe9ff, #f2f6ff);
  color: #2f5bff;
  font-size: 13px;
  font-weight: 800;
}

.request-body {
  min-width: 0;
}

.request-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 9px;

  h3 {
    margin: 0;
    color: #1b2d45;
    font-size: 14px;
    font-weight: 750;
  }

  a {
    display: block;
    margin-top: 2px;
    color: #7b8ca4;
    font-size: 10.5px;
    text-decoration: none;
  }
}

.request-status {
  display: inline-flex;
  padding: 4px 8px;
  border-radius: 999px;
  background: #fff7e6;
  color: #9a6700;
  font-size: 9px;
  font-weight: 750;
  white-space: nowrap;

  &.status-approved {
    background: #ecfdf3;
    color: #027a48;
  }

  &.status-rejected {
    background: #fef3f2;
    color: #b42318;
  }
}

.request-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 14px;
  margin-top: 8px;
  color: #718299;
  font-size: 10.5px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  > span > .iconify {
    color: #2f5bff;
    font-size: 13px;
  }

  strong {
    color: #40536c;
    font-weight: 700;
  }
}

.request-review-note {
  margin: 7px 0 0;
  color: #8b99ad;
  font-size: 10px;
}

.request-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  width: 175px;

  .primary-button,
  .secondary-button {
    min-height: 35px;
    padding: 0 10px;
    font-size: 10.5px;
  }

  .reject-button {
    color: #b42318;
  }
}

.role-select {
  display: flex;
  flex-direction: column;
  gap: 4px;

  span {
    color: #7d8da4;
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  select {
    width: 100%;
    height: 35px;
    padding: 0 8px;
    font-size: 10.5px;
  }
}

.spinning {
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 950px) {
  .invite-card {
    flex-direction: column;
    align-items: stretch;
  }

  .invite-actions {
    width: 100%;
  }

  .request-card {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .request-actions {
    grid-column: 1 / -1;
    width: 100%;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-end;
  }

  .role-select {
    flex: 1 1 200px;
  }
}

@media (max-width: 600px) {
  .page-header {
    flex-direction: column;
  }

  .requests-card {
    padding: 13px;
  }

  .requests-search {
    width: 100%;
  }
}
</style>
