
import { z } from 'zod'

class AuthValidation {
  readonly login = z.object({
    body: z.object({
      email: z
        .string()
        .trim()
        .email()
        .max(254)
        .transform((value) => value.toLowerCase()),

      password: z
        .string()
        .min(1)
        .max(72),
    }),
  })

  readonly refresh = z.object({
    body: z.object({
      refreshToken: z
        .string()
        .min(1),
    }),
  })

  readonly logout = z.object({
    body: z.object({
      refreshToken: z
        .string()
        .min(1),
    }),
  })
}

export default new AuthValidation()
