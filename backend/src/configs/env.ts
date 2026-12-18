import "dotenv/config";
import { z } from "zod";

class ConfigEnv {
  private readonly schema = z.object({
    APP_NAME: z.string().trim().min(1).default("BizzFlow"),
    APP_VERSION: z.string().trim().min(1).default("1.0.0"),

    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),

    PORT: z.coerce.number().int().min(1).max(65535).default(5050),

    API_PREFIX: z
      .string()
      .default("/api")
      .transform((value) => `/${value.replace(/^\/+|\/+$/g, "")}`),

    API_VERSION: z
      .string()
      .default("v1")
      .transform((value) => value.replace(/^\/+|\/+$/g, "")),

    MONGODB_URI: z.string().trim().min(1),
    MONGODB_DATABASE: z.string().trim().min(1).default("bizzflow"),
    MONGODB_TEST_DATABASE: z.string().trim().min(1).default("bizzflow_test"),

    CORS_ORIGIN: z.string().default("http://localhost:3003"),
    FRONTEND_URL: z.string().url().default("http://localhost:3003"),

    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_EXPIRES_IN_DAYS: z.coerce.number().int().positive().default(7),
    JWT_REFRESH_EXPIRES_IN_MINUTES: z.coerce
      .number()
      .int()
      .positive()
      .default(2),

    CSRF_SECRET: z.string().min(32),

    CLOUDINARY_CLOUD_NAME: z.string().trim().min(1),
    CLOUDINARY_API_KEY: z.string().trim().min(1),
    CLOUDINARY_API_SECRET: z.string().trim().min(1),

    // PayWay platform configuration
    PAYWAY_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    PAYWAY_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),

    // Per-business PayWay environments
    PAYWAY_SANDBOX_BASE_URL: z
      .string()
      .url()
      .default("https://checkout-sandbox.payway.com.kh"),

    // Set only after PayWay/ABA confirms the official production URL.
    PAYWAY_PRODUCTION_BASE_URL: z.string().url().optional(),

    PAYWAY_BASE_URL: z
      .string()
      .url()
      .default("https://checkout-sandbox.payway.com.kh"),

    PAYWAY_PURCHASE_URL: z
      .string()
      .default("api/payment-gateway/v1/payments/purchase"),

    PAYWAY_TRANSACTION_DETAIL_URL: z
      .string()
      .default("api/payment-gateway/v1/payments/transaction-detail"),

    PAYWAY_CLOSE_TRANSACTION_URL: z
      .string()
      .default("api/payment-gateway/v1/payments/close-transaction"),

    PAYWAY_CHECK_TRANSACTION_URL: z
      .string()
      .default("api/payment-gateway/v1/payments/check-transaction-2"),

    PAYWAY_REFUND_URL: z
      .string()
      .default("api/merchant-portal/merchant-access/online-transaction/refund"),

    PAYWAY_GET_LIST_URL: z
      .string()
      .default("api/payment-gateway/v1/payments/transaction-list-2"),

    PAYWAY_EXCHANGE_RATE_URL: z
      .string()
      .default("api/payment-gateway/v1/exchange-rate"),

    MERCHANTID: z.string().trim().default(""),
    RSAPUBLICKEY: z.string().default(""),
    RSAPRIVATEKEY: z.string().default(""),

    PAYMENT_CREDENTIAL_ENCRYPTION_KEY: z
      .string()
      .transform((value) => (value === "" ? undefined : value))
      .pipe(
        z
          .string()
          .regex(/^[a-fA-F0-9]{64}$/, "Must be a 64-character hexadecimal key")
          .optional(),
      ),
  });

  private readonly config = this.validate();

  private validate() {
    const result = this.schema.safeParse(process.env);

    if (!result.success) {
      console.error("Invalid environment configuration:");
      console.error(z.treeifyError(result.error));
      process.exit(1);
    }

    return result.data;
  }

  get APP_NAME() {
    return this.config.APP_NAME;
  }

  get APP_VERSION() {
    return this.config.APP_VERSION;
  }

  get NODE_ENV() {
    return this.config.NODE_ENV;
  }

  get PORT() {
    return this.config.PORT;
  }

  get API_PREFIX() {
    return this.config.API_PREFIX;
  }

  get API_VERSION() {
    return this.config.API_VERSION;
  }

  get API_BASE_PATH() {
    return `${this.config.API_PREFIX}/${this.config.API_VERSION}`;
  }

  get MONGODB_URI() {
    return this.config.MONGODB_URI;
  }

  get MONGODB_DATABASE() {
    return this.config.MONGODB_DATABASE;
  }

  get MONGODB_TEST_DATABASE() {
    return this.config.MONGODB_TEST_DATABASE;
  }

  get FRONTEND_URL() {
    return this.config.FRONTEND_URL;
  }

  get CORS_ORIGIN() {
    return this.config.CORS_ORIGIN;
  }

  get CORS_ORIGINS() {
    return this.config.CORS_ORIGIN.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  get JWT_ACCESS_SECRET() {
    return this.config.JWT_ACCESS_SECRET;
  }

  get JWT_ACCESS_EXPIRES_IN() {
    return this.config.JWT_ACCESS_EXPIRES_IN;
  }

  get JWT_REFRESH_EXPIRES_IN_DAYS() {
    return this.config.JWT_REFRESH_EXPIRES_IN_DAYS;
  }

  get JWT_REFRESH_EXPIRES_IN_MINUTES() {
    return this.config.JWT_REFRESH_EXPIRES_IN_MINUTES;
  }

  get JWT_REFRESH_EXPIRES_IN_MS() {
    const duration = this.IS_PRODUCTION
      ? this.config.JWT_REFRESH_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000
      : this.config.JWT_REFRESH_EXPIRES_IN_MINUTES * 60 * 1000;

    return duration;
  }

  get CSRF_SECRET() {
    return this.config.CSRF_SECRET;
  }

  get IS_PRODUCTION() {
    return this.config.NODE_ENV === "production";
  }

  get IS_DEVELOPMENT() {
    return this.config.NODE_ENV === "development";
  }

  get IS_TEST() {
    return this.config.NODE_ENV === "test";
  }

  get CLOUDINARY_CLOUD_NAME() {
    return this.config.CLOUDINARY_CLOUD_NAME;
  }

  get CLOUDINARY_API_KEY() {
    return this.config.CLOUDINARY_API_KEY;
  }

  get CLOUDINARY_API_SECRET() {
    return this.config.CLOUDINARY_API_SECRET;
  }

  // ABA Payway
  get PAYWAY_ENABLED() {
    return this.config.PAYWAY_ENABLED;
  }

  get PAYWAY_ENVIRONMENT() {
    return this.config.PAYWAY_ENVIRONMENT;
  }

  get PAYWAY_BASE_URL() {
    return this.config.PAYWAY_BASE_URL;
  }

  /**
   * Resolve PayWay endpoints for a specific business environment.
   * Production URL must be explicitly configured after provider confirmation.
   */
  getPayWayUrls(environment: "sandbox" | "production") {
    const baseUrl =
      environment === "sandbox"
        ? this.config.PAYWAY_SANDBOX_BASE_URL
        : this.config.PAYWAY_PRODUCTION_BASE_URL;

    if (!baseUrl) {
      throw new Error("PayWay production base URL is not configured");
    }

    const resolve = (path: string) =>
      new URL(path, `${baseUrl.replace(/\/$/, "")}/`).toString();

    return {
      baseUrl,
      purchase: resolve(this.config.PAYWAY_PURCHASE_URL),
      transactionDetail: resolve(this.config.PAYWAY_TRANSACTION_DETAIL_URL),
      closeTransaction: resolve(this.config.PAYWAY_CLOSE_TRANSACTION_URL),
      checkTransaction: resolve(this.config.PAYWAY_CHECK_TRANSACTION_URL),
      refund: resolve(this.config.PAYWAY_REFUND_URL),
      transactionList: resolve(this.config.PAYWAY_GET_LIST_URL),
      exchangeRate: resolve(this.config.PAYWAY_EXCHANGE_RATE_URL),
    };
  }

  get PAYWAY_PURCHASE_URL() {
    return new URL(this.config.PAYWAY_PURCHASE_URL, `${this.config.PAYWAY_BASE_URL}/`).toString();
  }

  get PAYWAY_TRANSACTION_DETAIL_URL() {
    return new URL(this.config.PAYWAY_TRANSACTION_DETAIL_URL, `${this.config.PAYWAY_BASE_URL}/`).toString();
  }

  get PAYWAY_CLOSE_TRANSACTION_URL() {
    return new URL(this.config.PAYWAY_CLOSE_TRANSACTION_URL, `${this.config.PAYWAY_BASE_URL}/`).toString();
  }

  get PAYWAY_CHECK_TRANSACTION_URL() {
    return new URL(this.config.PAYWAY_CHECK_TRANSACTION_URL, `${this.config.PAYWAY_BASE_URL}/`).toString();
  }

  get PAYWAY_REFUND_URL() {
    return new URL(this.config.PAYWAY_REFUND_URL, `${this.config.PAYWAY_BASE_URL}/`).toString();
  }

  get PAYWAY_GET_LIST_URL() {
    return new URL(this.config.PAYWAY_GET_LIST_URL, `${this.config.PAYWAY_BASE_URL}/`).toString();
  }

  get PAYWAY_EXCHANGE_RATE_URL() {
    return new URL(this.config.PAYWAY_EXCHANGE_RATE_URL, `${this.config.PAYWAY_BASE_URL}/`).toString();
  }

  get MERCHANTID() {
    return this.config.MERCHANTID;
  }

  get RSAPUBLICKEY() {
    return this.config.RSAPUBLICKEY;
  }

  get RSAPRIVATEKEY() {
    return this.config.RSAPRIVATEKEY;
  }

  get PAYMENT_CREDENTIAL_ENCRYPTION_KEY() {
    return this.config.PAYMENT_CREDENTIAL_ENCRYPTION_KEY;
  }
}

export default new ConfigEnv();
