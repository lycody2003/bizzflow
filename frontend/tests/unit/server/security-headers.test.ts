import { describe, expect, it } from 'vitest'

import { buildSecurityHeaders } from '../../../server/utils/security-headers'

describe('buildSecurityHeaders', () => {
  it('emits CSP, framing, and HSTS protections in production', () => {
    const headers = buildSecurityHeaders(
      'https://api.bizzflow.example/api/v1',
      true,
    )

    expect(headers['X-Frame-Options']).toBe('DENY')
    expect(headers['X-Content-Type-Options']).toBe('nosniff')
    expect(headers['Strict-Transport-Security']).toContain('max-age=31536000')

    const csp = headers['Content-Security-Policy']
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("connect-src 'self' https://api.bizzflow.example")
    expect(csp).not.toContain('unsafe-eval')
  })

  it('permits the local development server websocket and eval only outside production', () => {
    const headers = buildSecurityHeaders('http://localhost:5050/api/v1', false)
    const csp = headers['Content-Security-Policy']

    expect(csp).toContain('http://localhost:5050')
    expect(csp).toContain('ws:')
    expect(csp).toContain("'unsafe-eval'")
    expect(headers['Strict-Transport-Security']).toBeUndefined()
  })

  it('does not add a malformed or cross-origin source for a relative API base', () => {
    const headers = buildSecurityHeaders('/api/v1', true)

    expect(headers['Content-Security-Policy']).toContain(
      "connect-src 'self';",
    )
  })
})
