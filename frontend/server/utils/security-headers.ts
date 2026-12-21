function apiOriginFromBase(apiBase: string): string | null {
  try {
    const origin = new URL(apiBase).origin
    return origin === 'null' ? null : origin
  } catch {
    return null
  }
}

export function buildSecurityHeaders(
  apiBase: string,
  isProduction: boolean,
): Record<string, string> {
  const apiOrigin = apiOriginFromBase(apiBase)
  const connectSources = ["'self'"]

  if (apiOrigin) {
    connectSources.push(apiOrigin)
  }

  if (!isProduction) {
    connectSources.push('ws:', 'wss:')
  }

  const scriptSources = ["'self'", "'unsafe-inline'"]

  if (!isProduction) {
    scriptSources.push("'unsafe-eval'")
  }

  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    `connect-src ${connectSources.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
  ].join('; ')

  const headers: Record<string, string> = {
    'Content-Security-Policy': contentSecurityPolicy,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy':
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'X-DNS-Prefetch-Control': 'off',
  }

  if (isProduction) {
    headers['Strict-Transport-Security'] =
      'max-age=31536000; includeSubDomains'
  }

  return headers
}
