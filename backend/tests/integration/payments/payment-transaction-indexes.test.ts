import mongoose from "mongoose";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import PaymentTransaction from "../../../src/models/payment-transaction.model";
import {
  connectTestDatabase,
  disconnectTestDatabase,
} from "../sales/sales.test-setup";

const createdIds: mongoose.Types.ObjectId[] = [];

function createPayload(overrides: Record<string, unknown> = {}) {
  const _id = new mongoose.Types.ObjectId();

  // Track only records created or attempted by this test file.
  createdIds.push(_id);

  return {
    _id,
    businessId: new mongoose.Types.ObjectId(),
    saleId: new mongoose.Types.ObjectId(),
    provider: "payway",
    amount: mongoose.Types.Decimal128.fromString("25.00"),
    currency: "USD",
    status: "pending",
    saleCompletionStatus: "pending",
    idempotencyKey: `payment-${_id.toString()}`,
    ...overrides,
  };
}

describe("PaymentTransaction Database Indexes", () => {
  beforeAll(async () => {
    await connectTestDatabase();

    await PaymentTransaction.createCollection().catch(() => undefined);

    // Ensure the indexes exist before running uniqueness tests.
    await PaymentTransaction.createIndexes();
  });

  afterAll(async () => {
    try {
      if (createdIds.length > 0) {
        await PaymentTransaction.deleteMany({
          _id: { $in: createdIds },
        });
      }
    } finally {
      await disconnectTestDatabase();
    }
  });

  it("rejects duplicate idempotency keys within the same business", async () => {
    const businessId = new mongoose.Types.ObjectId();
    const idempotencyKey = "duplicate-idempotency-key";

    await PaymentTransaction.create(
      createPayload({ businessId, idempotencyKey }),
    );

    await expect(
      PaymentTransaction.create(
        createPayload({ businessId, idempotencyKey }),
      ),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it("rejects duplicate provider transaction IDs within the same business", async () => {
    const businessId = new mongoose.Types.ObjectId();
    const providerTransactionId = "payway-transaction-001";

    await PaymentTransaction.create(
      createPayload({ businessId, providerTransactionId }),
    );

    await expect(
      PaymentTransaction.create(
        createPayload({ businessId, providerTransactionId }),
      ),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it("allows the same idempotency key across different businesses", async () => {
    const idempotencyKey = "shared-idempotency-key";

    const first = await PaymentTransaction.create(
      createPayload({
        businessId: new mongoose.Types.ObjectId(),
        idempotencyKey,
      }),
    );

    const second = await PaymentTransaction.create(
      createPayload({
        businessId: new mongoose.Types.ObjectId(),
        idempotencyKey,
      }),
    );

    expect(first.idempotencyKey).toBe(second.idempotencyKey);
    expect(first.businessId.toString()).not.toBe(
      second.businessId.toString(),
    );
  });

  it("allows the same provider transaction ID across different businesses", async () => {
    const providerTransactionId = "payway-shared-transaction";

    const first = await PaymentTransaction.create(
      createPayload({
        businessId: new mongoose.Types.ObjectId(),
        providerTransactionId,
      }),
    );

    const second = await PaymentTransaction.create(
      createPayload({
        businessId: new mongoose.Types.ObjectId(),
        providerTransactionId,
      }),
    );

    expect(first.providerTransactionId).toBe(
      second.providerTransactionId,
    );

    expect(first.businessId.toString()).not.toBe(
      second.businessId.toString(),
    );
  });

  it("allows multiple payment attempts for the same sale with different idempotency keys", async () => {
    const businessId = new mongoose.Types.ObjectId();
    const saleId = new mongoose.Types.ObjectId();

    const first = await PaymentTransaction.create(
      createPayload({
        businessId,
        saleId,
        idempotencyKey: "sale-attempt-001",
      }),
    );

    const second = await PaymentTransaction.create(
      createPayload({
        businessId,
        saleId,
        idempotencyKey: "sale-attempt-002",
      }),
    );

    expect(first.saleId.toString()).toBe(second.saleId.toString());
    expect(first.idempotencyKey).not.toBe(second.idempotencyKey);
  });
});
