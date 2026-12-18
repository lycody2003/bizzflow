interface ApiErrorLike {
  data?: unknown
  response?: {
    _data?: unknown
    status?: number
  }
  statusCode?: number
  status?: number
  message?: unknown
}

function readMessage(value: unknown): string | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { message?: unknown }).message === 'string'
  ) {
    const message = (value as { message: string }).message.trim()
    return message || null
  }

  return null
}

/**
 * Returns the API's own error message instead of ofetch's raw
 * `[POST] "http://…": 404 Not Found` text. Network-level failures fall back
 * to a user-friendly message.
 */
export function getApiErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (typeof error === 'object' && error !== null) {
    const candidate = error as ApiErrorLike

    const apiMessage =
      readMessage(candidate.data) ??
      readMessage(candidate.response?._data)

    if (apiMessage) {
      return apiMessage
    }

    if (typeof candidate.message === 'string') {
      const message = candidate.message.trim()

      const isRawFetchMessage =
        /^\[(GET|POST|PUT|PATCH|DELETE)\]/i.test(message) ||
        /:\s*\d{3}\s/.test(message) ||
        /fetch|network|load failed/i.test(message) ||
        message.includes('/api/')

      if (message && !isRawFetchMessage) {
        return message
      }
    }
  }

  return fallback
}
