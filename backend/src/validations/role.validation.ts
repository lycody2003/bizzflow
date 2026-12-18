import { z } from "zod";
import { isPermissionKey } from "../shared/constants/permission-catalog";

const roleIdSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid role ID."),
});

const permissionsSchema = z
  .array(
    z.string().refine(isPermissionKey, {
      message: "One or more permission keys are not supported.",
    }),
  )
  .max(100)
  .refine(
    (permissions) => new Set(permissions).size === permissions.length,
    "Duplicate permissions are not allowed.",
  );

export const getRolesSchema = z.object({
  query: z.object({
    status: z.enum(["all", "active", "inactive"]).default("active"),
    search: z.string().trim().max(100).default(""),
  }),
});

export const createRoleSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(60),
    description: z.string().trim().max(250).default(""),
    permissions: permissionsSchema.default([]),
  }),
});

export const updateRoleSchema = z.object({
  params: roleIdSchema,
  body: z.object({
    name: z.string().trim().min(2).max(60).optional(),
    description: z.string().trim().max(250).optional(),
    permissions: permissionsSchema.optional(),
    isActive: z.boolean().optional(),
  }).refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided.",
  ),
});

export const roleIdParamSchema = z.object({
  params: roleIdSchema,
});

export type GetRolesQuery = z.infer<typeof getRolesSchema>["query"];
export type CreateRoleBody = z.infer<typeof createRoleSchema>["body"];
export type UpdateRoleBody = z.infer<typeof updateRoleSchema>["body"];
