import { createHmac } from "node:crypto";

export interface PayWayPurchaseInput {
  req_time: string;
  merchant_id: string;
  tran_id: string;
  amount: string;
  items?: string;
  shipping?: string;
  firstname?: string;
  lastname?: string;
  email?: string;
  phone?: string;
  type?: string;
  payment_option?: string;
  return_url?: string;
  cancel_url?: string;
  continue_success_url?: string;
  return_deeplink?: string;
  currency?: string;
  custom_fields?: string;
  return_params?: string;
  view_type?: string;
  payment_gate?: string;
  payout?: string;
  lifetime?: string;
  additional_params?: string;
  google_pay_token?: string;
  skip_success_page?: string;
  credit_narration?: string;
  debit_narration?: string;
}

export type PayWayPurchasePayload = Record<string, string>;

const REQUEST_FIELDS: readonly (keyof PayWayPurchaseInput)[] = [
  "req_time",
  "merchant_id",
  "tran_id",
  "amount",
  "items",
  "shipping",
  "firstname",
  "lastname",
  "email",
  "phone",
  "type",
  "payment_option",
  "return_url",
  "cancel_url",
  "continue_success_url",
  "return_deeplink",
  "currency",
  "custom_fields",
  "return_params",
  "view_type",
  "payment_gate",
  "payout",
  "lifetime",
  "additional_params",
  "google_pay_token",
  "skip_success_page",
  "credit_narration",
  "debit_narration",
];

const HASH_FIELDS: readonly (keyof PayWayPurchaseInput)[] = [
  "req_time",
  "merchant_id",
  "tran_id",
  "amount",
  "items",
  "shipping",
  "firstname",
  "lastname",
  "email",
  "phone",
  "type",
  "payment_option",
  "return_url",
  "cancel_url",
  "continue_success_url",
  "return_deeplink",
  "currency",
  "custom_fields",
  "return_params",
  "payout",
  "lifetime",
  "additional_params",
  "google_pay_token",
  "skip_success_page",
  "credit_narration",
  "debit_narration",
];

export class PayWayPurchaseService {
  constructor(
    private readonly getApiKey: () => string | undefined,
  ) {}

  buildPurchasePayload(
    input: PayWayPurchaseInput,
  ): PayWayPurchasePayload {
    const apiKey = this.getApiKey();

    if (!apiKey?.trim()) {
      throw new Error("PayWay API key is not configured.");
    }

    const requiredFields: (keyof PayWayPurchaseInput)[] = [
      "req_time",
      "merchant_id",
      "tran_id",
      "amount",
    ];

    for (const field of requiredFields) {
      if (!input[field]?.trim()) {
        throw new Error(`PayWay purchase field "${field}" is required.`);
      }
    }

    const hashInput = HASH_FIELDS
      .map((field) => input[field] ?? "")
      .join("");

    const hash = createHmac("sha512", apiKey)
      .update(hashInput, "utf8")
      .digest("base64");

    const payload: PayWayPurchasePayload = {};

    for (const field of REQUEST_FIELDS) {
      const value = input[field];

      if (value !== undefined) {
        payload[field] = value;
      }
    }

    payload.hash = hash;

    return payload;
  }
}
