
import type { Request } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'

class RateLimitMiddleware {
  readonly login = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many login attempts. Please try again later.',
    },
  })

  readonly registrationOtp = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many verification code requests. Please try again later.',
    },
  })

  readonly registrationVerify = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many verification attempts. Please try again later.',
    },
  })

  readonly refresh = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many token refresh requests. Please try again later.',
    },
  })

  readonly superAdminLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many super admin login attempts. Please try again later.',
    },
  })

  readonly superAdminRefresh = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many super admin refresh requests. Please try again later.',
    },
  })

  readonly csrfToken = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      message: 'Too many CSRF token requests. Please try again later.',
    },
  })

  readonly passwordChange = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request) =>
      req.auth?.userId ?? ipKeyGenerator(req.ip ?? ''),
    message: {
      success: false,
      message: 'Too many password change attempts. Please try again later.',
    },
  })
}

export default new RateLimitMiddleware()
