import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const mocks = vi.hoisted(() => ({
  saleFindOne: vi.fn(),
  saleFindOneAndUpdate: vi.fn(),
  saleUpdateOne: vi.fn(),
  transactionFindOne: vi.fn(),
  transactionCreate: vi.fn(),
}));

vi.mock("../../../../src/models/sale.model", () => ({
  default: {
    findOne: mocks.saleFindOne,
    findOneAndUpdate: mocks.saleFindOneAndUpdate,
    updateOne: mocks.saleUpdateOne,
  },
}));

vi.mock("../../../../src/models/payment-transaction.model", () => ({
  default: {
    findOne: mocks.transactionFindOne,
    create: mocks.transactionCreate,
  },
}));

import Sale from "../../../../src/models/sale.model";
import PaymentTransaction from "../../../../src/models/payment-transaction.model";
import payWayCheckoutService, {
  PayWayPreflightError,
} from "../../../../src/services/payments/payway-checkout.service";
import { PayWayPaymentService } from "../../../../src/services/payments/payway-payment.service";

describe("PayWayPaymentService", () => {
  const businessId = new mongoose.Types.ObjectId().toString();
  const saleId = new mongoose.Types.ObjectId().toString();
  const idempotencyKey = "test-payment-001";

  let service: PayWayPaymentService;
  let transaction: {
    _id: mongoose.Types.ObjectId;
    saleId: mongoose.Types.ObjectId;
    amount: mongoose.Types.Decimal128;
    currency: string;
    status: string;
    qrString: string | null;
    merchantTransactionId: string;
    save: ReturnType<typeof vi.fn>;
  };

  const sale = {
    _id: new mongoose.Types.ObjectId(saleId),
    grandTotal: "12.50",
    currency: "USD",
    payments: [],
  };

  const input = {
    businessId,
    saleId,
    idempotencyKey,
  };

  beforeEach(() => {
    vi.clearAllMocks();

    service = new PayWayPaymentService();

    transaction = {
      _id: new mongoose.Types.ObjectId(),
      saleId: new mongoose.Types.ObjectId(saleId),
      amount: mongoose.Types.Decimal128.fromString("12.50"),
      currency: "USD",
      status: "pending",
      qrString: null,
      merchantTransactionId: "TEST-MERCHANT-001",
      save: vi.fn().mockResolvedValue(undefined),
    };

    mocks.transactionFindOne.mockResolvedValue(null);
    mocks.saleFindOne.mockResolvedValue(sale);
    mocks.saleFindOneAndUpdate.mockResolvedValue(sale);
    mocks.saleUpdateOne.mockResolvedValue({ modifiedCount: 1 });
    mocks.transactionCreate.mockResolvedValue(transaction);
  });

  it("marks preflight failures as failed and releases its own reservation", async () => {
    const originalError = new Error("PayWay credentials are missing");

    vi.spyOn(payWayCheckoutService, "createCheckout").mockRejectedValue(
      new PayWayPreflightError(originalError),
    );

    await expect(service.initiatePayment(input)).rejects.toBe(originalError);

    expect(transaction.status).toBe("failed");
    expect(transaction.save).toHaveBeenCalledOnce();

    const reservationUpdate = mocks.saleFindOneAndUpdate.mock.calls[0];
    const acquiredLockToken =
      reservationUpdate[1].$set.paymentReservation.lockToken;

    expect(acquiredLockToken).toBeTruthy();

    expect(mocks.saleUpdateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: saleId,
        businessId,
        "paymentReservation.lockToken": acquiredLockToken,
      }),
      {
        $set: {
          paymentReservation: null,
        },
      },
    );
  });

  it("keeps the transaction pending and reservation when provider outcome is uncertain", async () => {
    const networkError = new Error("PayWay request timed out");

    vi.spyOn(payWayCheckoutService, "createCheckout").mockRejectedValue(
      networkError,
    );

    await expect(service.initiatePayment(input)).rejects.toBe(networkError);

    expect(transaction.status).toBe("pending");
    expect(transaction.save).not.toHaveBeenCalled();
    expect(mocks.saleUpdateOne).not.toHaveBeenCalled();
  });

  it("returns an existing transaction without creating another checkout", async () => {
    const existingTransaction = {
      ...transaction,
      status: "pending",
      amount: mongoose.Types.Decimal128.fromString("12.50"),
      saleId: new mongoose.Types.ObjectId(saleId),
      qrString: "EXISTING-KHQR-DATA",
    };

    mocks.transactionFindOne.mockResolvedValue(existingTransaction);

    const result = await service.initiatePayment(input);

    expect(result).toMatchObject({
      paymentTransactionId: existingTransaction._id.toString(),
      status: "pending",
      amount: "12.50",
      currency: "USD",
      qrString: "EXISTING-KHQR-DATA",
    });

    expect(mocks.saleFindOne).not.toHaveBeenCalled();
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.transactionCreate).not.toHaveBeenCalled();
  });

  it("rejects an idempotency key belonging to another sale", async () => {
    const existingTransaction = {
      ...transaction,
      saleId: new mongoose.Types.ObjectId(),
    };

    mocks.transactionFindOne.mockResolvedValue(existingTransaction);

    await expect(service.initiatePayment(input)).rejects.toMatchObject({
      statusCode: 409,
      message: "This idempotency key belongs to another sale.",
    });

    expect(mocks.saleFindOne).not.toHaveBeenCalled();
    expect(mocks.transactionCreate).not.toHaveBeenCalled();
  });

  it("resumes an active reservation when a new idempotency key is supplied", async () => {
    const reservedSale = {
      ...sale,
      paymentReservation: {
        idempotencyKey: "previous-attempt-key",
        lockToken: "reservation-lock",
        createdAt: new Date(),
      },
    };
    const activeTransaction = {
      ...transaction,
      status: "pending",
      qrString: "EXISTING-KHQR-DATA",
      merchantTransactionId: "EXISTING-MERCHANT-TX",
    };

    mocks.transactionFindOne
      .mockResolvedValueOnce(null)
      .mockReturnValueOnce({
        sort: vi.fn().mockResolvedValue(activeTransaction),
      } as never);
    mocks.saleFindOne.mockResolvedValue(reservedSale);

    const result = await service.initiatePayment({
      ...input,
      idempotencyKey: "fresh-idempotency-key",
    });

    expect(result).toMatchObject({
      paymentTransactionId: activeTransaction._id.toString(),
      status: "pending",
      qrString: "EXISTING-KHQR-DATA",
    });

    expect(mocks.transactionFindOne).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId,
        saleId,
        provider: "payway",
        idempotencyKey: "previous-attempt-key",
      }),
    );
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.transactionCreate).not.toHaveBeenCalled();
  });

  it("uses the amount and currency from the atomically locked sale", async () => {
    const lockedSale = {
      ...sale,
      grandTotal: "100.00",
      currency: "USD",
      paymentReservation: {
        idempotencyKey,
        lockToken: "locked-token",
        createdAt: new Date(),
      },
    };

    mocks.saleFindOneAndUpdate.mockResolvedValue(lockedSale);
    vi.spyOn(payWayCheckoutService, "createCheckout").mockResolvedValue({
      status: { code: "00", tran_id: "MERCHANT-001" },
    });

    await service.initiatePayment(input);

    const created = mocks.transactionCreate.mock.calls[0][0];
    expect(created.amount.toString()).toBe("100.00");
    expect(created.currency).toBe("USD");

    expect(payWayCheckoutService.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        purchase: expect.objectContaining({
          amount: "100.00",
          currency: "USD",
        }),
      }),
    );
  });
});
