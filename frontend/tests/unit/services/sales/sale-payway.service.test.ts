import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SaleService } from '../../../../app/services/sale/sale.service'
import type { SaleRepository } from '../../../../app/repositories/contracts/sale.repository'

describe('SaleService PayWay checkout', () => {
  const saleId = 'sale-1'
  const businessId = 'business-1'
  const transactionId = 'payment-transaction-1'

  let repository: SaleRepository
  let service: SaleService

  beforeEach(() => {
    repository = {
      initiatePaywayPayment: vi.fn(),
      verifyPaywayPayment: vi.fn(),
      cancelPaywayPayment: vi.fn(),
    } as unknown as SaleRepository

    service = new SaleService(repository)
  })

  it('trims the idempotency key before starting a PayWay payment', async () => {
    await service.initiatePaywayPayment(
      saleId,
      businessId,
      '  payment-key-001  ',
    )

    expect(repository.initiatePaywayPayment).toHaveBeenCalledWith(
      saleId,
      businessId,
      'payment-key-001',
    )
  })

  it('rejects a missing or too-long idempotency key', async () => {
    await expect(
      service.initiatePaywayPayment(saleId, businessId, '  '),
    ).rejects.toThrow('A valid payment idempotency key is required.')

    await expect(
      service.initiatePaywayPayment(saleId, businessId, 'x'.repeat(129)),
    ).rejects.toThrow('A valid payment idempotency key is required.')

    expect(repository.initiatePaywayPayment).not.toHaveBeenCalled()
  })

  it('verifies a PayWay payment using the selected sale', async () => {
    const result = {
      paymentTransactionId: transactionId,
      status: 'pending' as const,
      saleCompletionStatus: 'pending' as const,
      sale: null,
    }

    vi.mocked(repository.verifyPaywayPayment).mockResolvedValue(result)

    await expect(
      service.verifyPaywayPayment(saleId, businessId, transactionId),
    ).resolves.toEqual(result)

    expect(repository.verifyPaywayPayment).toHaveBeenCalledWith(
      saleId,
      businessId,
      transactionId,
    )
  })

  it('rejects a missing payment transaction ID when verifying or cancelling', async () => {
    await expect(
      service.verifyPaywayPayment(saleId, businessId, '  '),
    ).rejects.toThrow('PayWay payment transaction ID is required.')

    await expect(
      service.cancelPaywayPayment(saleId, businessId, ''),
    ).rejects.toThrow('PayWay payment transaction ID is required.')

    expect(repository.verifyPaywayPayment).not.toHaveBeenCalled()
    expect(repository.cancelPaywayPayment).not.toHaveBeenCalled()
  })

  it('cancels a PayWay payment for the selected sale', async () => {
    await service.cancelPaywayPayment(saleId, businessId, transactionId)

    expect(repository.cancelPaywayPayment).toHaveBeenCalledWith(
      saleId,
      businessId,
      transactionId,
    )
  })

  it('rejects a missing business ID before calling the repository', async () => {
    await expect(
      service.verifyPaywayPayment(saleId, '  ', transactionId),
    ).rejects.toThrow('Business ID is required.')

    expect(repository.verifyPaywayPayment).not.toHaveBeenCalled()
  })
})
