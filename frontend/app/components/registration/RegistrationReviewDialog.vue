<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { RegistrationRequestItem } from '~/types/registration'

type ReviewMode = 'approve' | 'reject'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    mode: ReviewMode
    request: RegistrationRequestItem | null
    roleName?: string | null
    processing?: boolean
    errorMessage?: string
  }>(),
  {
    roleName: null,
    processing: false,
    errorMessage: '',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: [payload: { reason?: string }]
}>()

const reason = ref('')
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const confirmButtonRef = ref<HTMLButtonElement | null>(null)

const fullName = computed(() => {
  if (!props.request) return 'this applicant'
  return `${props.request.firstName} ${props.request.lastName}`.trim() || props.request.email
})

const initials = computed(() => {
  if (!props.request) return '?'
  return (
    (props.request.firstName.charAt(0) + props.request.lastName.charAt(0)).toUpperCase() ||
    '?'
  )
})

const requestTypeLabel = computed(() =>
  props.request?.requestType === 'staff_join'
    ? 'Staff join request'
    : 'New business application',
)

const businessLabel = computed(
  () => props.request?.businessName || props.request?.business?.name || '—',
)

const assignedRoleName = computed(
  () => props.roleName || props.request?.requestedRole?.name || null,
)

const title = computed(() =>
  props.mode === 'approve'
    ? `Approve ${fullName.value}?`
    : `Reject ${fullName.value}?`,
)

const description = computed(() =>
  props.mode === 'approve'
    ? 'Their account will become active immediately. BizzFlow will send them an approval email so they can sign in.'
    : 'No account will be created. The applicant will receive an email with this decision.',
)

const confirmLabel = computed(() => {
  if (props.processing) {
    return props.mode === 'approve' ? 'Approving...' : 'Rejecting...'
  }

  return props.mode === 'approve' ? 'Approve & send email' : 'Reject & send email'
})

function closeDialog() {
  if (props.processing) return
  emit('update:modelValue', false)
}

function submitDialog() {
  if (props.processing) return

  emit(
    'confirm',
    props.mode === 'reject'
      ? { reason: reason.value.trim() || undefined }
      : {},
  )
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.modelValue) {
    event.preventDefault()
    closeDialog()
  }
}

async function focusDialog() {
  await nextTick()

  if (props.mode === 'reject') {
    textareaRef.value?.focus()
  } else {
    confirmButtonRef.value?.focus()
  }
}

watch(
  () => props.modelValue,
  isOpen => {
    if (isOpen) {
      reason.value = ''
      void focusDialog()
    }
  },
)

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="review-dialog">
      <div
        v-if="modelValue && request"
        class="registration-review-overlay"
        @click.self="closeDialog"
      >
        <section
          class="registration-review-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="registration-review-title"
        >
          <button
            type="button"
            class="review-close"
            aria-label="Close review dialog"
            :disabled="processing"
            @click="closeDialog"
          >
            <Icon name="lucide:x" />
          </button>

          <span class="review-icon" :class="`review-${mode}`">
            <Icon :name="mode === 'approve' ? 'lucide:user-check' : 'lucide:user-x'" />
          </span>

          <span class="review-eyebrow">
            {{ mode === 'approve' ? 'Approve registration' : 'Reject registration' }}
          </span>
          <h2 id="registration-review-title">{{ title }}</h2>
          <p class="review-description">{{ description }}</p>

          <div class="review-request">
            <div class="review-person">
              <span class="review-avatar">{{ initials }}</span>
              <div>
                <strong>{{ fullName }}</strong>
                <span>{{ request.email }}</span>
              </div>
            </div>

            <dl class="review-details">
              <div>
                <dt>Request</dt>
                <dd>{{ requestTypeLabel }}</dd>
              </div>
              <div>
                <dt>Business</dt>
                <dd>{{ businessLabel }}</dd>
              </div>
              <div v-if="request.requestType === 'staff_join'">
                <dt>{{ mode === 'approve' ? 'Assigned role' : 'Requested role' }}</dt>
                <dd>{{ mode === 'approve' ? (assignedRoleName || 'Not selected') : (request.requestedRole?.name || 'Not specified') }}</dd>
              </div>
            </dl>
          </div>

          <div v-if="mode === 'reject'" class="review-reason">
            <label for="registration-reject-reason">
              Reason <span>optional</span>
            </label>
            <textarea
              id="registration-reject-reason"
              ref="textareaRef"
              v-model="reason"
              maxlength="500"
              rows="3"
              placeholder="Let them know why this request was not approved..."
              :disabled="processing"
            />
            <small>{{ reason.length }} / 500 · Included in the rejection email</small>
          </div>

          <p v-if="errorMessage" class="review-error" role="alert">
            <Icon name="lucide:triangle-exclamation-point" />
            {{ errorMessage }}
          </p>

          <div class="review-actions">
            <button
              type="button"
              class="review-cancel"
              :disabled="processing"
              @click="closeDialog"
            >
              {{ mode === 'approve' ? 'Cancel' : 'Keep request' }}
            </button>
            <button
              ref="confirmButtonRef"
              type="button"
              class="review-confirm"
              :class="`confirm-${mode}`"
              :disabled="processing"
              @click="submitDialog"
            >
              <Icon
                v-if="processing"
                name="lucide:loader-circle"
                class="review-spinner"
              />
              {{ confirmLabel }}
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.registration-review-overlay {
  position: fixed;
  inset: 0;
  z-index: 1400;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overflow-y: auto;
  background: rgb(7 17 36 / 64%);
  backdrop-filter: blur(8px);
}

.registration-review-dialog {
  position: relative;
  width: 100%;
  max-width: 470px;
  padding: 27px;
  border: 1px solid rgb(255 255 255 / 25%);
  border-radius: 24px;
  background: #fff;
  box-shadow: 0 38px 90px -32px rgb(2 12 32 / 72%);
  font-family: var(--font-display);
  color: #0d1b2e;
}

.review-close {
  position: absolute;
  top: 15px;
  right: 15px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 9px;
  background: #f2f5fa;
  color: #5d6d83;
  font-size: 19px;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: #e9eff9;
    color: #1a2a40;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.review-icon {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  margin-bottom: 13px;
  border-radius: 16px;
  font-size: 24px;

  &.review-approve {
    background: #ecfdf3;
    color: #087a45;
  }

  &.review-reject {
    background: #fef3f2;
    color: #b42318;
  }
}

.review-eyebrow {
  color: #2f5bff;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}

.registration-review-dialog h2 {
  margin: 5px 38px 7px 0;
  font-size: 25px;
  font-weight: 800;
  letter-spacing: -0.04em;
  line-height: 1.15;
}

.review-description {
  margin: 0 0 17px;
  color: #687991;
  font-size: 12px;
  line-height: 1.65;
}

.review-request {
  padding: 13px;
  border: 1px solid #dce6f3;
  border-radius: 15px;
  background: #f8faff;
}

.review-person {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e5edf8;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong,
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    color: #223651;
    font-size: 12px;
    font-weight: 750;
  }

  span {
    color: #8191a7;
    font-size: 10px;
  }
}

.review-avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: #e5eeff;
  color: #2f5bff;
  font-size: 11px;
  font-weight: 800;
}

.review-details {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 10px 0 0;

  > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  dt {
    color: #8a99ad;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  dd {
    margin: 0;
    overflow: hidden;
    color: #344861;
    font-size: 10.5px;
    font-weight: 700;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.review-reason {
  margin-top: 15px;

  label {
    display: block;
    margin-bottom: 6px;
    color: #354860;
    font-size: 11px;
    font-weight: 750;

    span {
      margin-left: 3px;
      color: #93a1b4;
      font-size: 9px;
      font-weight: 500;
    }
  }

  textarea {
    box-sizing: border-box;
    width: 100%;
    min-height: 86px;
    padding: 10px 11px;
    resize: vertical;
    border: 1px solid #d8e2f0;
    border-radius: 12px;
    background: #fbfcff;
    color: #1d3049;
    font: inherit;
    font-size: 11px;
    line-height: 1.55;
    outline: none;

    &:focus {
      border-color: #2f5bff;
      box-shadow: 0 0 0 4px rgb(47 91 255 / 12%);
    }
  }

  small {
    display: block;
    margin-top: 5px;
    color: #8e9db2;
    font-size: 9px;
  }
}

.review-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 13px 0 0;
  padding: 9px 10px;
  border: 1px solid #fecdca;
  border-radius: 10px;
  background: #fef3f2;
  color: #b42318;
  font-size: 10.5px;
  line-height: 1.5;

  > .iconify {
    flex: none;
    margin-top: 1px;
    font-size: 13px;
  }
}

.review-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.review-cancel,
.review-confirm {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  padding: 0 15px;
  border-radius: 11px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 750;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.review-cancel {
  border: 1px solid #d8e2f0;
  background: #fff;
  color: #42556e;

  &:hover:not(:disabled) {
    background: #f7faff;
  }
}

.review-confirm {
  border: 1px solid transparent;
  color: #fff;

  &.confirm-approve {
    background: linear-gradient(180deg, #3d68ff 0%, #2f5bff 100%);
    box-shadow: 0 14px 24px -16px rgb(47 91 255 / 75%);

    &:hover:not(:disabled) {
      background: linear-gradient(180deg, #315cff 0%, #1c43d6 100%);
    }
  }

  &.confirm-reject {
    background: #c4322b;

    &:hover:not(:disabled) {
      background: #a92a24;
    }
  }
}

.review-spinner {
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.review-dialog-enter-active,
.review-dialog-leave-active {
  transition: opacity 0.18s ease;

  .registration-review-dialog {
    transition: transform 0.18s ease;
  }
}

.review-dialog-enter-from,
.review-dialog-leave-to {
  opacity: 0;

  .registration-review-dialog {
    transform: translateY(8px) scale(0.985);
  }
}

@media (max-width: 520px) {
  .registration-review-dialog {
    padding: 22px;
  }

  .review-actions {
    flex-direction: column-reverse;
  }

  .review-cancel,
  .review-confirm {
    width: 100%;
  }
}
</style>
