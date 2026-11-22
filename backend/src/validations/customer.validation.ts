import { z } from "zod";

const customerIdSchema = z
  .string()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid customer ID");

const customerTypeSchema = z.enum(["individual", "business"]);

const customerNameSchema = z
  .string()
  .trim()
  .min(2, "Customer name must be at least 2 characters")
  .max(150, "Customer name cannot exceed 150 characters");

const companyNameSchema = z
  .string()
  .trim()
  .min(2, "Company name must be at least 2 characters")
  .max(150, "Company name cannot exceed 150 characters");

const optionalStringSchema = (maxLength: number, field: string) =>
  z
    .string()
    .trim()
    .max(maxLength, `${field} cannot exceed ${maxLength} characters`)
    .nullable()
    .optional();

const customerSearchSchema = z
  .string()
  .trim()
  .max(100, "Search cannot exceed 100 characters")
  .optional();

const customerStatusSchema = z
  .enum(["all", "active", "inactive"])
  .default("active");

const customerPageSchema = z.coerce
  .number()
  .int("Page must be an integer")
  .min(1, "Page must be at least 1")
  .default(1);

const customerLimitSchema = z.coerce
  .number()
  .int("Limit must be an integer")
  .min(1, "Limit must be at least 1")
  .max(100, "Limit cannot exceed 100")
  .default(20);

const customerSortBySchema = z
  .enum(["createdAt", "customerCode", "name", "companyName"])
  .default("createdAt");

const customerSortOrderSchema = z
  .enum(["asc", "desc"])
  .default("desc");

const customerCreateBodySchema = z.discriminatedUnion("customerType", [
  z.object({
    customerType: z.literal("individual"),
    name: customerNameSchema,
    contactPerson: optionalStringSchema(150, "Contact person"),
    phone: optionalStringSchema(30, "Phone"),
    email: z.string().trim().email("Invalid email address").max(150).nullable().optional(),
    address: optionalStringSchema(300, "Address"),
    notes: optionalStringSchema(1000, "Notes"),
  }),
  z.object({
    customerType: z.literal("business"),
    companyName: companyNameSchema,
    contactPerson: optionalStringSchema(150, "Contact person"),
    phone: optionalStringSchema(30, "Phone"),
    email: z.string().trim().email("Invalid email address").max(150).nullable().optional(),
    address: optionalStringSchema(300, "Address"),
    notes: optionalStringSchema(1000, "Notes"),
  }),
]);

const customerUpdateBodySchema = z
  .object({
    name: customerNameSchema.optional(),
    companyName: companyNameSchema.optional(),
    contactPerson: optionalStringSchema(150, "Contact person"),
    phone: optionalStringSchema(30, "Phone"),
    email: z.string().trim().email("Invalid email address").max(150).nullable().optional(),
    address: optionalStringSchema(300, "Address"),
    notes: optionalStringSchema(1000, "Notes"),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field is required for update",
  );

class CustomerValidation {
  readonly getAll = z.object({
    query: z.object({
      search: customerSearchSchema,
      customerType: customerTypeSchema.optional(),
      status: customerStatusSchema,
      page: customerPageSchema,
      limit: customerLimitSchema,
      sortBy: customerSortBySchema,
      sortOrder: customerSortOrderSchema,
    }),
  });

  readonly getById = z.object({
    params: z.object({
      id: customerIdSchema,
    }),
  });

  readonly create = z.object({
    body: customerCreateBodySchema,
  });

  readonly update = z.object({
    params: z.object({
      id: customerIdSchema,
    }),
    body: customerUpdateBodySchema,
  });
}

export default new CustomerValidation();
