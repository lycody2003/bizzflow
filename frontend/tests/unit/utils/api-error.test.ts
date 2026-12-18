import { describe, expect, it } from 'vitest'

import { getApiErrorMessage } from '../../../app/utils/api-error'

describe('getApiErrorMessage', () => {
  const fallback = 'Unable to start the payment.'

  it('prefers the API response message over the raw fetch error', () => {
    const error = Object.assign(
      new Error(
        '[POST] "http://localhost:5050/api/v1/sales/1/payments/payway": 404 Not Found',
      ),
      {
        data: { message: 'Draft sale not found.' },
      },
    )

    expect(getApiErrorMessage(error, fallback)).toBe('Draft sale not found.')
  })

  it('reads the nested response body used by the API composable', () => {
    const error = {
      response: {
        status: 403,
        _data: { message: 'PayWay configuration is disabled' },
      },
      message: 'forbidden',
    }

    expect(getApiErrorMessage(error, fallback)).toBe(
      'PayWay configuration is disabled',
    )
  })

  it('does not expose ofetch URLs when no API message exists', () => {
    const error = new Error(
      '[POST] "http://localhost:5050/api/v1/sales/1/payments/payway": 404 Not Found',
    )

    expect(getApiErrorMessage(error, fallback)).toBe(fallback)
  })

  it('does not expose a network-level fetch error', () => {
    expect(getApiErrorMessage(new Error('fetch failed'), fallback)).toBe(fallback)
  })

  it('keeps a friendly non-network error message', () => {
    expect(
      getApiErrorMessage(new Error('A valid payment idempotency key is required.'), fallback),
    ).toBe('A valid payment idempotency key is required.')
  })

  it('returns the fallback for non-error values', () => {
    expect(getApiErrorMessage(null, fallback)).toBe(fallback)
    expect(getApiErrorMessage('oops', fallback)).toBe(fallback)
  })
})
