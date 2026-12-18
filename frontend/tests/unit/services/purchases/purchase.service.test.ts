import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PurchaseService } from '../../../../app/services/purchase/purchase.service'
import type { PurchaseRepository } from '../../../../app/repositories/contracts/purchase.repository'

describe('PurchaseService', () => {
  const purchaseId = 'purchase-1'
  const businessId = 'business-1'

  let repository: PurchaseRepository
  let service: PurchaseService

  const validInput = {
    currency: 'USD' as const,
    supplier: {
      name: '  Acme Supplies  ',
      phone: ' 012345678 ',
      email: 'supplier@example.com',
      address: '',
    },
    supplierInvoiceNumber: ' SUP-1001 ',
    items: [
      { productId: ' product-1 ', variantId: ' ', quantity: 2, unitCost: 5 },
    ],
    discount: { type: 'fixed' as const, value: 1 },
    notes: '  Restock  ',
  }

  beforeEach(() => {
    repository = {
      create: vi.fn(),
      complete: vi.fn(),
      cancel: vi.fn(),
      recordPayment: vi.fn(),
      findAll: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
      deleteDraft: vi.fn(),
    } as unknown as PurchaseRepository

    service = new PurchaseService(repository)
  })

  it('normalizes supplier details and item input before creating a draft', async () => {
    vi.mocked(repository.create).mockResolvedValue({} as never)

    await service.createDraftPurchase(validInput)

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        supplier: {
          name: 'Acme Supplies',
          phone: '012345678',
          email: 'supplier@example.com',
          address: null,
        },
        supplierInvoiceNumber: 'SUP-1001',
        notes: 'Restock',
        items: [
          {
            productId: 'product-1',
            variantId: null,
            quantity: 2,
            unitCost: 5,
          },
        ],
      }),
    )
  })

  it('rejects an empty item list', async () => {
    await expect(
      service.createDraftPurchase({ ...validInput, items: [] }),
    ).rejects.toThrow('At least one purchase item is required.')

    expect(repository.create).not.toHaveBeenCalled()
  })

  it('rejects an invalid quantity or unit cost', async () => {
    await expect(
      service.createDraftPurchase({
        ...validInput,
        items: [{ productId: 'p', quantity: 0, unitCost: 4 }],
      }),
    ).rejects.toThrow('Purchase quantity must be a positive integer.')

    await expect(
      service.createDraftPurchase({
        ...validInput,
        items: [{ productId: 'p', quantity: 1, unitCost: -1 }],
      }),
    ).rejects.toThrow('Unit cost must be a non-negative number.')

    expect(repository.create).not.toHaveBeenCalled()
  })

  it('rejects a percentage discount above 100', async () => {
    await expect(
      service.createDraftPurchase({
        ...validInput,
        discount: { type: 'percentage', value: 120 },
      }),
    ).rejects.toThrow('Percentage discount cannot exceed 100.')

    expect(repository.create).not.toHaveBeenCalled()
  })

  it('completes a purchase through the repository', async () => {
    vi.mocked(repository.complete).mockResolvedValue({} as never)

    await service.completePurchase(purchaseId, businessId)

    expect(repository.complete).toHaveBeenCalledWith(purchaseId, businessId)
  })

  it('trims the cancellation reason and rejects an empty one', async () => {
    vi.mocked(repository.cancel).mockResolvedValue({} as never)

    await service.cancelPurchase(purchaseId, businessId, {
      reason: '  Wrong bill  ',
    })

    expect(repository.cancel).toHaveBeenCalledWith(purchaseId, businessId, {
      reason: 'Wrong bill',
    })

    await expect(
      service.cancelPurchase(purchaseId, businessId, { reason: '   ' }),
    ).rejects.toThrow('Cancellation reason is required.')
  })

  it('validates and normalizes supplier payment input', async () => {
    vi.mocked(repository.recordPayment).mockResolvedValue({} as never)

    await service.recordPayment(purchaseId, businessId, {
      amount: 25,
      method: 'cash',
      note: '  Cash to driver  ',
    })

    expect(repository.recordPayment).toHaveBeenCalledWith(
      purchaseId,
      businessId,
      {
        amount: 25,
        method: 'cash',
        note: 'Cash to driver',
      },
    )

    await expect(
      service.recordPayment(purchaseId, businessId, {
        amount: 0,
        method: 'cash',
      }),
    ).rejects.toThrow('Payment amount must be greater than zero.')

    await expect(
      service.recordPayment(purchaseId, businessId, {
        amount: 1,
        method: 'cheque' as never,
      }),
    ).rejects.toThrow('Invalid payment method.')
  })

  it('validates list filters', async () => {
    await expect(
      service.getPurchases(businessId, { page: 0 }),
    ).rejects.toThrow('Page must be at least 1.')

    expect(repository.findAll).not.toHaveBeenCalled()
  })
})
