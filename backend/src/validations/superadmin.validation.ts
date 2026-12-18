import { z } from "zod";

import { isSubscriptionModuleKey } from "../shared/constants/subscription-modules";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid ID.");

const emailField = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const planModules = z
  .array(
    z.string().refine(isSubscriptionModuleKey, {
      message: "One or more plan modules are not supported.",
    }),
  )
  .min(1, "Select at least one module.")
  .max(20)
  .refine(
    (modules) => new Set(modules).size === modules.length,
    "Duplicate modules are not allowed.",
  );

const nullableStaffLimit = z
  .number()
  .int()
  .min(0, "Staff limit cannot be negative.")
  .max(100000)
  .nullable();

const dateField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format.");

export const superAdminLoginSchema = z.object({
  body: z.object({
    email: emailField,
    password: z.string().min(1).max(72),
  }),
});

export const getSuperAdminPlansSchema = z.object({
  query: z.object({
    search: z.string().trim().max(100).default(""),
    status: z.enum(["all", "active", "inactive"]).default("all"),
  }),
});

export const createSuperAdminPlanSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500).default(""),
    price: z.number().min(0).max(1_000_000),
    currency: z.enum(["USD", "KHR"]).default("USD"),
    billingCycle: z.enum(["monthly", "yearly"]).default("monthly"),
    modules: planModules,
    staffLimit: nullableStaffLimit.default(null),
    isActive: z.boolean().default(true),
  }),
});

export const updateSuperAdminPlanSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      description: z.string().trim().max(500).optional(),
      price: z.number().min(0).max(1_000_000).optional(),
      currency: z.enum(["USD", "KHR"]).optional(),
      billingCycle: z.enum(["monthly", "yearly"]).optional(),
      modules: planModules.optional(),
      staffLimit: nullableStaffLimit.optional(),
      isActive: z.boolean().optional(),
    })
    .refine(
      (data) => Object.keys(data).length > 0,
      "At least one field must be provided.",
    ),
});

export const superAdminPlanIdSchema = z.object({
  params: z.object({ id: objectId }),
});

export const getSuperAdminBusinessesSchema = z.object({
  query: z.object({
    search: z.string().trim().max(100).default(""),
    subscriptionStatus: z
      .enum(["all", "active", "inactive", "expired", "none"])
      .default("all"),
    planId: objectId.optional(),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  }),
});

export const superAdminBusinessIdSchema = z.object({
  params: z.object({ businessId: objectId }),
});

export const assignSuperAdminSubscriptionSchema = z.object({
  params: z.object({ businessId: objectId }),
  body: z.object({
    planId: objectId,
    status: z.enum(["active", "inactive"]).default("active"),
    endsAt: dateField.nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  }),
});

const paymentEnvironment = z.enum(["sandbox", "production"]);

export const superAdminPaymentConfigQuerySchema = z.object({
  body: z.object({}),
  query: z.object({
    environment: paymentEnvironment,
  }),
  params: z.object({}),
});

export const saveSuperAdminPaymentConfigSchema = z.object({
  body: z.object({
    environment: paymentEnvironment,
    merchantId: z.string().trim().min(1).max(30),
    apiKey: z.string().min(1).max(500),
  }),
  query: z.object({}),
  params: z.object({}),
});

export const superAdminPaymentEnvironmentSchema = z.object({
  body: z.object({
    environment: paymentEnvironment,
  }),
  query: z.object({}),
  params: z.object({}),
});
