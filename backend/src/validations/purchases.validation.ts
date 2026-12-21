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

const supplier = z
  .object({
    name: z.string().trim().max(150).nullable().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    email: z.string().trim().max(150).nullable().optional(),
    address: z.string().trim().max(500).nullable().optional(),
  })
  .nullable()
  .optional();

const item = z.object({
  productId: z.string().min(1),
  variantId: z.string().nullable().optional(),
  quantity: z.number().int().positive(),
  unitCost: moneyValue,
});

const createDraft = z.object({
  body: z.object({
    supplier,
    supplierInvoiceNumber: z.string().trim().max(100).nullable().optional(),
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
    supplier,
    supplierInvoiceNumber: z.string().trim().max(100).nullable().optional(),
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
  body: z.object({}),
  query: z.object({}),
  params: z.object({ id: z.string() }),
});

const cancel = z.object({
  body: z.object({
    reason: z.string().trim().min(1).max(500),
  }),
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
  list,
};
