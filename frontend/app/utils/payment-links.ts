const PAYWAY_DOMAIN = 'payway.com.kh'

const ABA_DEEPLINK_PROTOCOLS = new Set([
  'abamobilebank:',
  'abapay:',
])

function isPayWayHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === PAYWAY_DOMAIN || host.endsWith(`.${PAYWAY_DOMAIN}`)
}

function parseHttpsUrl(value: string | null | undefined): URL | null {
  if (!value) return null

  try {
    const url = new URL(value)

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !isPayWayHost(url.hostname)
    ) {
      return null
    }

    return url
  } catch {
    return null
  }
}

export function getSafePayWayCheckoutUrl(
  value: string | null | undefined,
): string {
  return parseHttpsUrl(value)?.toString() ?? ''
}

export function getSafePayWayQrImage(
  value: string | null | undefined,
): string {
  if (!value) return ''

  if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=\r\n]+$/i.test(value)) {
    return value
  }

  return parseHttpsUrl(value)?.toString() ?? ''
}

export function getSafeAbaDeeplink(
  value: string | null | undefined,
): string {
  if (!value) return ''

  try {
    const url = new URL(value)

    const safeHttps = parseHttpsUrl(value)

    if (safeHttps) {
      return safeHttps.toString()
    }

    if (
      !ABA_DEEPLINK_PROTOCOLS.has(url.protocol) ||
      url.username ||
      url.password ||
      url.href.length > 2048
    ) {
      return ''
    }

    return url.toString()
  } catch {
    return ''
  }
}
