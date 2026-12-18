import { describe, expect, it } from 'vitest'

import {
  ProductImageService,
} from '../../../app/services/products/product-image.service'

import type {
  ProductImage,
  ProductImageRepository,
} from '../../../app/repositories/contracts/product-image.repository'

class InMemoryProductImageRepository implements ProductImageRepository {
  private readonly images = new Map<string, ProductImage>()

  private key(productId: string, businessId: string): string {
    return `${businessId}:${productId}`
  }

  async save(image: ProductImage): Promise<void> {
    this.images.set(this.key(image.productId, image.businessId), image)
  }

  async findByProductId(
    productId: string,
    businessId: string,
  ): Promise<ProductImage | null> {
    return this.images.get(this.key(productId, businessId)) ?? null
  }

  async delete(productId: string, businessId: string): Promise<void> {
    this.images.delete(this.key(productId, businessId))
  }
}

function createValidPngFile(name = 'product.png'): File {
  const pngSignature = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47,
    0x0d, 0x0a, 0x1a, 0x0a,
  ])

  return new File([pngSignature], name, { type: 'image/png' })
}

describe('Product image integration (service + in-memory repository)', () => {
  it('uploads and retrieves an image for the owning business', async () => {
    const service = new ProductImageService(
      new InMemoryProductImageRepository(),
    )

    await service.upload('product-1', 'business-1', createValidPngFile())

    const result = await service.getImage('product-1', 'business-1')

    expect(result).toMatchObject({
      productId: 'product-1',
      businessId: 'business-1',
      mimeType: 'image/png',
    })
    expect(result?.blob).toBeInstanceOf(Blob)
  })

  it('keeps images isolated between businesses', async () => {
    const service = new ProductImageService(
      new InMemoryProductImageRepository(),
    )

    await service.upload(
      'same-product-id',
      'business-1',
      createValidPngFile('business-1.png'),
    )

    await expect(
      service.getImage('same-product-id', 'business-2'),
    ).resolves.toBeNull()

    await expect(
      service.getImage('same-product-id', 'business-1'),
    ).resolves.not.toBeNull()
  })

  it('replaces an existing image for the same product and business', async () => {
    const service = new ProductImageService(
      new InMemoryProductImageRepository(),
    )

    await service.upload(
      'product-1',
      'business-1',
      createValidPngFile('first.png'),
    )
    const first = await service.getImage('product-1', 'business-1')

    await service.upload(
      'product-1',
      'business-1',
      createValidPngFile('replacement.png'),
    )
    const replacement = await service.getImage('product-1', 'business-1')

    expect(first?.blob).not.toBe(replacement?.blob)
    expect(replacement?.productId).toBe('product-1')
  })

  it('deletes only the image belonging to the specified business', async () => {
    const service = new ProductImageService(
      new InMemoryProductImageRepository(),
    )

    await service.upload(
      'product-1',
      'business-1',
      createValidPngFile('business-1.png'),
    )
    await service.upload(
      'product-1',
      'business-2',
      createValidPngFile('business-2.png'),
    )

    await service.delete('product-1', 'business-1')

    await expect(
      service.getImage('product-1', 'business-1'),
    ).resolves.toBeNull()

    await expect(
      service.getImage('product-1', 'business-2'),
    ).resolves.not.toBeNull()
  })
})
