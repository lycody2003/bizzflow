import { beforeEach, describe, expect, it, vi } from 'vitest'

import createBusinessPaymentConfigRepository from '../../../../app/repositories/api/business-payment-config.repository'

describe('BusinessPaymentConfigRepository', () => {
  const request = vi.fn()

  const configuration = {
    id: 'config-1',
    provider: 'payway' as const,
    environment: 'sandbox' as const,
    merchantId: 'merchant-001',
    status: 'disabled' as const,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }

  beforeEach(() => {
    request.mockReset()
    vi.stubGlobal('useApi', vi.fn(() => ({ request })))
  })

  it('loads the sandbox configuration', async () => {
    request.mockResolvedValue({ success: true, data: configuration })

    const repository = createBusinessPaymentConfigRepository()

    await expect(repository.get('sandbox')).resolves.toEqual(configuration)
    expect(request).toHaveBeenCalledWith(
      '/businesses/me/payment-config?environment=sandbox',
      { method: 'GET', requiresAuth: true },
    )
  })

  it('loads PayWay availability for the current environment', async () => {
    const availability = {
      available: true,
      environment: 'sandbox',
      status: 'active',
    }
    request.mockResolvedValue({ success: true, data: availability })

    const repository = createBusinessPaymentConfigRepository()

    await expect(repository.getStatus()).resolves.toEqual(availability)
    expect(request).toHaveBeenCalledWith(
      '/businesses/me/payment-config/status',
      { method: 'GET', requiresAuth: true },
    )
  })

  it('activates the selected environment with CSRF protection', async () => {
    const active = { ...configuration, status: 'active' as const }
    request.mockResolvedValue({ success: true, data: active })

    const repository = createBusinessPaymentConfigRepository()

    await expect(repository.activate('sandbox')).resolves.toEqual(active)
    expect(request).toHaveBeenCalledWith(
      '/businesses/me/payment-config/activate',
      {
        method: 'POST',
        body: { environment: 'sandbox' },
        requiresAuth: true,
        requiresCsrf: true,
      },
    )
  })

  it('deactivates the selected environment with CSRF protection', async () => {
    request.mockResolvedValue({ success: true, data: configuration })

    const repository = createBusinessPaymentConfigRepository()

    await expect(repository.deactivate('sandbox')).resolves.toEqual(configuration)
    expect(request).toHaveBeenCalledWith(
      '/businesses/me/payment-config/deactivate',
      {
        method: 'POST',
        body: { environment: 'sandbox' },
        requiresAuth: true,
        requiresCsrf: true,
      },
    )
  })

  it('throws when activation fails', async () => {
    request.mockResolvedValue({
      success: false,
      message: 'PayWay rejected the Merchant ID or API Key.',
      data: null,
    })

    const repository = createBusinessPaymentConfigRepository()

    await expect(repository.activate('sandbox')).rejects.toThrow(
      'PayWay rejected the Merchant ID or API Key.',
    )
  })
})
