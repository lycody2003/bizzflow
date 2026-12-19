export type RegistrationRequestType = 'new_business' | 'staff_join'

export type RegistrationRequestStatus =
  | 'pending_email'
  | 'pending_approval'
  | 'approved'
  | 'rejected'

export interface RegistrationOtpInput {
  firstName: string
  lastName: string
  email: string
  password: string
  requestType: RegistrationRequestType
  businessName?: string | null
  businessId?: string | null
  requestedRoleId?: string | null
}

export interface RegistrationOtpResponse {
  email: string
  expiresAt: string
  expiresInMinutes: number
  requestType: RegistrationRequestType
  businessName: string | null
}

export interface RegistrationBusinessRoleOption {
  id: string
  name: string
  description: string
}

export interface RegistrationBusinessInfo {
  id: string
  name: string
  roles: RegistrationBusinessRoleOption[]
}

export interface RegistrationRequestItem {
  id: string
  firstName: string
  lastName: string
  email: string
  requestType: RegistrationRequestType
  status: RegistrationRequestStatus
  businessName: string | null
  business: { id: string; name: string } | null
  requestedRole: {
    id: string
    name: string
    description: string
  } | null
  emailVerifiedAt: string | null
  reviewedByType: 'owner' | 'superadmin' | null
  reviewedAt: string | null
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
}

export interface RegistrationListResult {
  items: RegistrationRequestItem[]
  pagination: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

export interface RegistrationActionResponse {
  request: RegistrationRequestItem
  approvedUserId?: string | null
  emailSent: boolean
}
