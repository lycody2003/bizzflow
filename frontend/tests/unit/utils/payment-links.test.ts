import { describe, expect, it } from 'vitest'

import {
  getSafeAbaDeeplink,
  getSafePayWayCheckoutUrl,
  getSafePayWayQrImage,
} from '../../../app/utils/payment-links'

describe('PayWay URL validation', () => {
  it('allows HTTPS URLs on the PayWay domain and its subdomains', () => {
    const checkout = 'https://checkout-sandbox.payway.com.kh/checkout/123'

    expect(getSafePayWayCheckoutUrl(checkout)).toBe(checkout)
    expect(getSafePayWayQrImage(checkout)).toBe(checkout)
    expect(getSafeAbaDeeplink(checkout)).toBe(checkout)
  })

  it.each([
    'https://checkout.payway.com.kh.evil.test/checkout',
    'https://checkout.payway.com.kh@evil.test/checkout',
    'http://checkout.payway.com.kh/checkout',
    'https://checkout.payway.com.kh:8443/checkout',
    '//checkout.payway.com.kh/checkout',
    'javascript:alert(1)',
  ])('rejects untrusted checkout URL %s', (url) => {
    expect(getSafePayWayCheckoutUrl(url)).toBe('')
  })

  it('accepts raster QR data URLs and rejects active data types', () => {
    expect(
      getSafePayWayQrImage('data:image/png;base64,iVBORw0KGgo='),
    ).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(getSafePayWayQrImage('data:image/svg+xml;base64,PHN2Zz4=')).toBe('')
    expect(getSafePayWayQrImage('data:text/html;base64,PHNjcmlwdD4=')).toBe('')
    expect(getSafePayWayQrImage('https://evil.test/qr.png')).toBe('')
  })

  it('allows only ABA deep-link schemes', () => {
    expect(getSafeAbaDeeplink('abamobilebank://pay/123')).toBe(
      'abamobilebank://pay/123',
    )
    expect(getSafeAbaDeeplink('abapay://pay/123')).toBe('abapay://pay/123')
    expect(getSafeAbaDeeplink('javascript:alert(1)')).toBe('')
    expect(getSafeAbaDeeplink('data:text/html,<script>alert(1)</script>')).toBe('')
    expect(getSafeAbaDeeplink('www.evil.test')).toBe('')
  })
})
