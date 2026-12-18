import { z } from "zod";

const dateKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

class DashboardValidation {
  readonly getOverview = z.object({
    body: z.object({}),
    query: z.object({
      from: dateKey.optional(),
      to: dateKey.optional(),
      currency: z.enum(["USD", "KHR"]).optional(),
    }),
    params: z.object({}),
  });
}

export default new DashboardValidation();
