import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  PayWayPurchaseService,
  type PayWayPurchaseInput,
} from "../../../../src/services/payments/payway-purchase.service";

const TEST_API_KEY = "test-payway-api-key";

const createService = () =>
  new PayWayPurchaseService(() => TEST_API_KEY);

const requiredInput: PayWayPurchaseInput = {
  req_time: "20261211120000",
  merchant_id: "test-merchant",
  tran_id: "ORDER123",
  amount: "10.00",
};

const expectedHash = (value: string) =>
  createHmac("sha512", TEST_API_KEY)
    .update(value, "utf8")
    .digest("base64");

describe("PayWayPurchaseService", () => {
  it("builds a purchase payload with a valid HMAC-SHA512 hash", () => {
    const payload = createService().buildPurchasePayload(requiredInput);

    const expectedInput =
      requiredInput.req_time +
      requiredInput.merchant_id +
      requiredInput.tran_id +
      requiredInput.amount;

    expect(payload.hash).toBe(expectedHash(expectedInput));
    expect(payload.merchant_id).toBe("test-merchant");
    expect(payload.tran_id).toBe("ORDER123");
    expect(payload.amount).toBe("10.00");
  });

  it("includes optional fields in the hash in ABA-defined order", () => {
    const input: PayWayPurchaseInput = {
      ...requiredInput,
      items: "BASE64_ITEMS",
      shipping: "1.00",
      firstname: "Test",
      lastname: "Customer",
      email: "test@example.com",
      phone: "012345678",
      type: "purchase",
      payment_option: "abapay_khqr_deeplink",
      return_url: "RETURN",
      cancel_url: "CANCEL",
      continue_success_url: "SUCCESS",
      return_deeplink: "DEEPLINK",
      currency: "USD",
      custom_fields: "CUSTOM",
      return_params: "PARAMS",
      payout: "PAYOUT",
      lifetime: "10",
      additional_params: "ADDITIONAL",
      google_pay_token: "GOOGLE",
      skip_success_page: "1",
      credit_narration: "CREDIT",
      debit_narration: "DEBIT",
    };

    const expectedInput = [
      input.req_time,
      input.merchant_id,
      input.tran_id,
      input.amount,
      input.items,
      input.shipping,
      input.firstname,
      input.lastname,
      input.email,
      input.phone,
      input.type,
      input.payment_option,
      input.return_url,
      input.cancel_url,
      input.continue_success_url,
      input.return_deeplink,
      input.currency,
      input.custom_fields,
      input.return_params,
      input.payout,
      input.lifetime,
      input.additional_params,
      input.google_pay_token,
      input.skip_success_page,
      input.credit_narration,
      input.debit_narration,
    ].join("");

    const payload = createService().buildPurchasePayload(input);

    expect(payload.hash).toBe(expectedHash(expectedInput));
  });

  it("does not include undefined optional fields in the payload", () => {
    const payload = createService().buildPurchasePayload(requiredInput);

    expect(payload.items).toBeUndefined();
    expect(payload.shipping).toBeUndefined();
    expect(payload.payment_option).toBeUndefined();
    expect(payload.hash).toBe(
      expectedHash(
        requiredInput.req_time +
          requiredInput.merchant_id +
          requiredInput.tran_id +
          requiredInput.amount,
      ),
    );
  });

  it("does not include view_type or payment_gate in the hash", () => {
    const base = createService().buildPurchasePayload(requiredInput);

    const withDisplayOptions = createService().buildPurchasePayload({
      ...requiredInput,
      view_type: "hosted",
      payment_gate: "0",
    });

    expect(withDisplayOptions.hash).toBe(base.hash);
    expect(withDisplayOptions.view_type).toBe("hosted");
    expect(withDisplayOptions.payment_gate).toBe("0");
  });

  it("rejects a missing API key", () => {
    const service = new PayWayPurchaseService(() => undefined);

    expect(() => service.buildPurchasePayload(requiredInput)).toThrow(
      "PayWay API key is not configured.",
    );
  });

  it("rejects a missing required field", () => {
    const input = {
      ...requiredInput,
      tran_id: "",
    };

    expect(() => createService().buildPurchasePayload(input)).toThrow(
      'PayWay purchase field "tran_id" is required.',
    );
  });
});
