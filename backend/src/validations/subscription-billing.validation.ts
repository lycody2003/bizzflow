import { z } from "zod";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid ID.");

export const subscriptionCheckoutSchema = z.object({
  body: z.object({
    planId: objectId,
    idempotencyKey: z
      .string()
      .trim()
      .min(8, "A valid idempotency key is required.")
      .max(128, "Idempotency key is too long."),
  }),
  query: z.object({}),
  params: z.object({}),
});

export const subscriptionPaymentActionSchema = z.object({
  body: z.object({}),
  query: z.object({}),
  params: z.object({
    paymentId: objectId,
  }),
});
