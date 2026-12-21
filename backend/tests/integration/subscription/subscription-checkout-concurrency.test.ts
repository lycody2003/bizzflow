import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import app from "../../../src/app";
import configEnv from "../../../src/configs/env";
import SubscriptionPayment from "../../../src/models/subscription-payment.model";
import SubscriptionPlan from "../../../src/models/subscription-plan.model";
import platformPaymentConfigService from "../../../src/services/payments/platform-payment-config.service";
import { platformPayWayCheckoutService } from "../../../src/services/payments/platform-payway.service";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";
import {
  cleanupSalesFixtures,
  createSalesFixtures,
} from "../sales/sales.fixtures";

const api = configEnv.API_BASE_PATH;

describe("Subscription checkout concurrency", () => {
  let owner: Awaited<ReturnType<typeof createSalesFixtures>>;
  let plan: any;
  let csrfToken = "";

  beforeAll(async () => {
    await connectTestDatabase();
    owner = await createSalesFixtures({ subscription: false });

    const csrfResponse = await request(app).get(`${api}/csrf/token`);
    csrfToken = csrfResponse.body.data.csrfToken as string;

    plan = await SubscriptionPlan.create({
      name: `Checkout Race ${owner.businessId}`,
      nameKey: `checkout race ${owner.businessId}`.toLowerCase(),
      description: "Concurrent checkout protection test",
      price: 10,
      currency: "USD",
      billingCycle: "monthly",
      modules: ["dashboard", "sales"],
      staffLimit: 1,
      isActive: true,
    });

  });

  afterAll(async () => {
    vi.restoreAllMocks();

    if (owner) {
      await SubscriptionPayment.deleteMany({ businessId: owner.businessId });
    }

    if (plan) {
      await SubscriptionPlan.deleteOne({ _id: plan._id });
    }

    if (owner) {
      await cleanupSalesFixtures(owner.businessId, owner.userId);
    }

    await disconnectTestDatabase();
  });

  it("allows only one pending checkout when several requests race", async () => {
    vi.spyOn(
      platformPaymentConfigService,
      "getPaymentAvailability",
    ).mockResolvedValue({
      available: true,
      environment: "sandbox",
      status: "active",
    });

    vi.spyOn(platformPayWayCheckoutService, "createCheckout").mockImplementation(
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 150));
        return {
          qrString: "TEST-QR",
          qrImage: "data:image/png;base64,VEVTVA==",
          abapay_deeplink: null,
          checkout_qr_url: null,
          transaction_id: "TEST-PROVIDER-TRANSACTION",
        };
      },
    );

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        request(app)
          .post(`${api}/subscription/checkout`)
          .set("Authorization", `Bearer ${owner.accessToken}`)
          .set("Cookie", `csrfToken=${csrfToken}`)
          .set("x-csrf-token", csrfToken)
          .send({
            planId: plan._id.toString(),
            idempotencyKey: `checkout-race-${index}`,
          }),
      ),
    );

    const statuses = responses.map((response) => response.status).sort();

    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(
      await SubscriptionPayment.countDocuments({
        businessId: owner.businessId,
      }),
    ).toBe(1);
  });
});
