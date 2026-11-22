import { z } from "zod";

const exchangeRateIdSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid exchange rate ID."),
});

export const createExchangeRateSchema = z.object({
  body: z.object({
    rate: z.coerce.number().finite().positive(),
    effectiveAt: z.string().datetime({ offset: true }),
    note: z.string().trim().max(500).optional(),
  }),
});

export const getExchangeRatesSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  }).refine(
    (data) => !data.from || !data.to || new Date(data.from) <= new Date(data.to),
    {
      message: "From date must be before or equal to To date.",
      path: ["from"],
    },
  ),
});

export const exchangeRateIdParamSchema = z.object({
  params: exchangeRateIdSchema,
});

export const updateCurrencySettingsSchema = z.object({
  body: z.object({
    timezone: z.string().trim().min(1).max(100).optional(),
  }).refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided.",
  ),
});

export type CreateExchangeRateBody = z.infer<
  typeof createExchangeRateSchema
>["body"];

export type GetExchangeRatesQuery = z.infer<
  typeof getExchangeRatesSchema
>["query"];

export type UpdateCurrencySettingsBody = z.infer<
  typeof updateCurrencySettingsSchema
>["body"];
