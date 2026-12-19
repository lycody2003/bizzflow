import { z } from "zod";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid ID.");

const email = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const firstName = z.string().trim().min(1).max(100);
const lastName = z.string().trim().min(1).max(100);
const password = z.string().min(8).max(72);

const requestRegistrationOtpBody = z
  .object({
    firstName,
    lastName,
    email,
    password,
    requestType: z.enum(["new_business", "staff_join"]).default("new_business"),
    businessName: z.string().trim().min(2).max(150).nullable().optional(),
    businessId: objectId.nullable().optional(),
    requestedRoleId: objectId.nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.requestType === "new_business") {
      if (!value.businessName) {
        ctx.addIssue({
          code: "custom",
          path: ["businessName"],
          message: "Business name is required.",
        });
      }
    } else {
      if (!value.businessId) {
        ctx.addIssue({
          code: "custom",
          path: ["businessId"],
          message: "A business is required to join a business.",
        });
      }

      if (!value.requestedRoleId) {
        ctx.addIssue({
          code: "custom",
          path: ["requestedRoleId"],
          message: "Please choose a role to request.",
        });
      }
    }
  });

export const requestRegistrationOtpSchema = z.object({
  body: requestRegistrationOtpBody,
  query: z.object({}),
  params: z.object({}),
});

export const verifyRegistrationOtpSchema = z.object({
  body: z.object({
    email,
    otp: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits."),
  }),
  query: z.object({}),
  params: z.object({}),
});

export const registrationBusinessInfoSchema = z.object({
  body: z.object({}),
  query: z.object({}),
  params: z.object({ businessId: objectId }),
});

const registrationListQuery = {
  status: z
    .enum(["pending_approval", "approved", "rejected", "all"])
    .default("pending_approval"),
  search: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
};

export const ownerRegistrationListSchema = z.object({
  body: z.object({}),
  query: z.object(registrationListQuery),
  params: z.object({}),
});

export const superAdminRegistrationListSchema = z.object({
  body: z.object({}),
  query: z.object({
    ...registrationListQuery,
    requestType: z
      .enum(["all", "new_business", "staff_join"])
      .default("all"),
  }),
  params: z.object({}),
});

const registrationIdParams = z.object({ registrationId: objectId });

export const approveRegistrationSchema = z.object({
  body: z.object({ roleId: objectId.optional() }),
  query: z.object({}),
  params: registrationIdParams,
});

export const rejectRegistrationSchema = z.object({
  body: z.object({
    reason: z.string().trim().max(500).optional(),
  }),
  query: z.object({}),
  params: registrationIdParams,
});
