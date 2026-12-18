import { z } from "zod";

class BusinessValidation {
  readonly update = z.object({
    body: z.object({
      name: z
        .string()
        .trim()
        .min(2, "Business name must be at least 2 characters")
        .max(150, "Business name cannot exceed 150 characters"),
    }),
  });

  readonly getPaymentConfig = z.object({
    body: z.object({}),
    query: z.object({
      environment: z.enum(["sandbox", "production"]),
    }),
    params: z.object({}),
  });

  readonly savePaymentConfig = z.object({
    body: z.object({
      environment: z.enum(["sandbox", "production"]),
      merchantId: z
        .string()
        .trim()
        .min(1, "PayWay Merchant ID is required")
        .max(30, "PayWay Merchant ID cannot exceed 30 characters"),
      apiKey: z
        .string()
        .min(1, "PayWay API Key is required")
        .max(500, "PayWay API Key cannot exceed 500 characters"),
    }),
    query: z.object({}),
    params: z.object({}),
  });

  readonly paymentConfigEnvironment = z.object({
    body: z.object({
      environment: z.enum(["sandbox", "production"]),
    }),
    query: z.object({}),
    params: z.object({}),
  });

}

export default new BusinessValidation();
