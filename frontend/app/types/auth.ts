export interface AuthSubscription {
  hasSubscription: boolean
  status: 'none' | 'active' | 'inactive' | 'expired'
  planId: string | null
  planName: string | null
  price: number | null
  currency: 'USD' | 'KHR' | null
  billingCycle: 'monthly' | 'yearly' | null
  modules: string[]
  staffLimit: number | null
  staffCount: number
  startsAt: string | null
  endsAt: string | null
}

export interface AuthUser {
  _id: string
  firstName: string
  lastName: string
  email: string
  businessId?: string
  avatarUrl: string | null
  status: 'active' | 'inactive' | 'suspended'
  lastLoginAt?: string | null
  createdAt: string
  updatedAt: string
  isOwner?: boolean
  permissions?: string[]
  role?: {
    id: string
    name: string
    description: string
    permissions: string[]
  } | null
  business?: {
    id: string
    name: string
    status: string
  }
  subscription?: AuthSubscription
}

export interface AuthResponse {
  user: AuthUser
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: string
}

export interface ApiResponse<T> {
  success: boolean
  message: string
  data?: T
  errors?: unknown
}

export interface LoginInput {
  email: string
  password: string
}

export interface RegisterInput {
  firstName: string
  lastName: string
  email: string
  password: string
}
