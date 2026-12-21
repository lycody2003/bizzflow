import { z } from "zod";

import { isSafeMoneyInput } from "../shared/helpers/money.helper";

const moneyValue = z
  .union([z.string(), z.number()])
  .refine(isSafeMoneyInput, {
    message: "Enter a valid amount with at most 6 decimal places.",
  });

const discount = z
  .object({
    type: z.enum(["fixed", "percentage"]),
    value: moneyValue,
  })
  .nullable()
  .optional();
const item = z.object({
  productId: z.string(),
  variantId: z.string().nullable().optional(),
  quantity: z.number().int().positive(),
  discount,
});
const createDraft = z.object({
  body: z.object({
    customerId: z.string().nullable().optional(),
    items: z.array(item).min(1),
    currency: z.enum(["USD", "KHR"]),
    discount,
    notes: z.string().max(1000).nullable().optional(),
  }),
  query: z.object({}),
  params: z.object({}),
});
const updateDraft = z.object({
  body: z.object({
    customerId: z.string().nullable().optional(),
    items: z.array(item).min(1).optional(),
    currency: z.enum(["USD", "KHR"]).optional(),
    discount,
    notes: z.string().max(1000).nullable().optional(),
  }),
  query: z.object({}),
  params: z.object({ id: z.string() }),
});
const id = z.object({
  body: z.object({}),
  query: z.object({}),
  params: z.object({ id: z.string() }),
});
const complete = z.object({
  body: z.object({
    method: z.literal("cash"),
    note: z.string().trim().max(500).nullable().optional(),
  }),
  query: z.object({}),
  params: z.object({ id: z.string() }),
});
const cancel = z.object({
  body: z.object({ reason: z.string().trim().min(1).max(500) }),
  query: z.object({}),
  params: z.object({ id: z.string() }),
});
const payment = z.object({
  body: z.object({
    amount: moneyValue,
    method: z.enum(["cash", "bank_transfer", "other"]),
    note: z.string().max(500).nullable().optional(),
  }),
  query: z.object({}),
  params: z.object({ id: z.string() }),
});
const refund = z.object({
  body: z.object({
    amount: moneyValue,
    reason: z.string().trim().min(1).max(500),
  }),
  query: z.object({}),
  params: z.object({ id: z.string() }),
});
const paywayInitiate = z.object({
  body: z.object({
    idempotencyKey: z.string().trim().min(1).max(128),
  }),
  query: z.object({}),
  params: z.object({ id: z.string().min(1) }),
});
const paywayVerify = z.object({
  body: z.object({
    paymentTransactionId: z.string().regex(/^[a-f\d]{24}$/i),
  }),
  query: z.object({}),
  params: z.object({ id: z.string().min(1) }),
});
const list = z.object({
  body: z.object({}),
  query: z.object({
    status: z.enum(["draft", "completed", "cancelled"]).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
  }),
  params: z.object({}),
});
export default {
  createDraft,
  updateDraft,
  id,
  complete,
  cancel,
  payment,
  paywayInitiate,
  paywayVerify,
  refund,
  list,
};
