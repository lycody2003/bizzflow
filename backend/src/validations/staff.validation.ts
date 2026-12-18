import { z } from "zod";

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid ID.");

const emailField = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const firstNameField = z.string().trim().min(1).max(100);
const lastNameField = z.string().trim().min(1).max(100);
const passwordField = z.string().min(8).max(72);

export const getStaffSchema = z.object({
  query: z.object({
    search: z.string().trim().max(100).default(""),
    status: z.enum(["all", "active", "inactive"]).default("all"),
    roleId: objectId.optional(),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  }),
});

export const createStaffSchema = z.object({
  body: z.object({
    firstName: firstNameField,
    lastName: lastNameField,
    email: emailField,
    password: passwordField,
    roleId: objectId,
  }),
});

export const updateStaffSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      firstName: firstNameField.optional(),
      lastName: lastNameField.optional(),
      email: emailField.optional(),
      password: passwordField.optional(),
      roleId: objectId.optional(),
      status: z.enum(["active", "inactive"]).optional(),
    })
    .refine(
      (data) => Object.keys(data).length > 0,
      "At least one field must be provided.",
    ),
});

export const staffIdParamSchema = z.object({
  params: z.object({ id: objectId }),
});

export type GetStaffQuery = z.infer<typeof getStaffSchema>["query"];
export type CreateStaffBody = z.infer<typeof createStaffSchema>["body"];
export type UpdateStaffBody = z.infer<typeof updateStaffSchema>["body"];
