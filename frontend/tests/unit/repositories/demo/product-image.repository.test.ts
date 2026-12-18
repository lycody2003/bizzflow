import { beforeEach, describe, expect, it, vi } from 'vitest'

import createProductImageApiRepository from '../../../../app/repositories/api/product-image.repository'
import type { ProductImage } from '../../../../app/repositories/contracts/product-image.repository'

describe('ProductImageApiRepository', () => {
  const request = vi.fn()
  const append = vi.fn()

  class TestFormData {
    append = append
  }

  beforeEach(() => {
    request.mockReset()
    append.mockReset()
    vi.stubGlobal('useApi', vi.fn(() => ({ request })))
    vi.stubGlobal('FormData', TestFormData)
  })

  it('uploads an image using the authenticated, CSRF-protected API', async () => {
    request.mockResolvedValue({
      success: true,
      data: { imageUrl: 'https://cdn.example.test/products/product-1.png' },
    })

    const repository = createProductImageApiRepository()
    const blob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: 'image/png',
    })

    const image: ProductImage = {
      productId: 'product-1',
      businessId: 'business-1',
      blob,
      imageUrl: null,
      mimeType: 'image/png',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }

    await repository.save(image)

    const [endpoint, options] = request.mock.calls[0]
    expect(endpoint).toBe('/products/product-1/image')
    expect(options.method).toBe('PUT')
    expect(options.requiresAuth).toBe(true)
    expect(options.requiresCsrf).toBe(true)
    expect(options.body).toBeInstanceOf(TestFormData)
    expect(append).toHaveBeenCalledWith('image', blob, 'product-image')
  })

  it('rejects upload when the image blob is missing', async () => {
    const repository = createProductImageApiRepository()

    await expect(repository.save({
      productId: 'product-1',
      businessId: 'business-1',
      blob: null,
      imageUrl: null,
      mimeType: 'image/png',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })).rejects.toThrow('Product image file is required.')

    expect(request).not.toHaveBeenCalled()
  })

  it('returns remote image metadata when the product has an image', async () => {
    request.mockResolvedValue({
      success: true,
      data: { imageUrl: 'https://cdn.example.test/products/product-1.png' },
    })

    const repository = createProductImageApiRepository()
    const result = await repository.findByProductId('product-1', 'business-1')

    expect(request).toHaveBeenCalledWith('/products/product-1', {
      method: 'GET',
      requiresAuth: true,
    })
    expect(result).toMatchObject({
      productId: 'product-1',
      businessId: 'business-1',
      blob: null,
      imageUrl: 'https://cdn.example.test/products/product-1.png',
      mimeType: 'image/remote',
    })
  })

  it('returns null when the API reports no image', async () => {
    request.mockResolvedValue({ success: true, data: { imageUrl: null } })

    const repository = createProductImageApiRepository()
    await expect(
      repository.findByProductId('product-1', 'business-1'),
    ).resolves.toBeNull()
  })

  it('returns null when the API request is unsuccessful', async () => {
    request.mockResolvedValue({
      success: false,
      data: { imageUrl: 'https://cdn.example.test/image.png' },
    })

    const repository = createProductImageApiRepository()
    await expect(
      repository.findByProductId('product-1', 'business-1'),
    ).resolves.toBeNull()
  })

  it('deletes an image using the authenticated, CSRF-protected API', async () => {
    request.mockResolvedValue({ success: true, data: null })

    const repository = createProductImageApiRepository()
    await repository.delete('product-1', 'business-1')

    expect(request).toHaveBeenCalledWith('/products/product-1/image', {
      method: 'DELETE',
      requiresAuth: true,
      requiresCsrf: true,
    })
  })

  it('throws when the API rejects image deletion', async () => {
    request.mockResolvedValue({
      success: false,
      message: 'Unable to remove image',
      data: null,
    })

    const repository = createProductImageApiRepository()
    await expect(
      repository.delete('product-1', 'business-1'),
    ).rejects.toThrow('Unable to remove image')
  })
})
