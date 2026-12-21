import { buildSecurityHeaders } from '../utils/security-headers'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  const apiBase =
    typeof config.public.apiBase === 'string'
      ? config.public.apiBase
      : ''

  const headers = buildSecurityHeaders(apiBase, !import.meta.dev)

  for (const [name, value] of Object.entries(headers)) {
    setResponseHeader(event, name, value)
  }

  removeResponseHeader(event, 'x-powered-by')
})
