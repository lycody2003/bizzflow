import { beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";

const mocks = vi.hoisted(() => ({
  saleFindOne: vi.fn(),
  saleFindOneAndUpdate: vi.fn(),
  saleUpdateOne: vi.fn(),
  transactionFindOne: vi.fn(),
  transactionFindOneAndUpdate: vi.fn(),
  transactionUpdateOne: vi.fn(),
  inventoryFindOneAndUpdate: vi.fn(),
  stockMovementCreate: vi.fn(),
  invoiceNext: vi.fn(),
  checkTransaction: vi.fn(),
  closeTransaction: vi.fn(),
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
    findOneAndUpdate: mocks.transactionFindOneAndUpdate,
    updateOne: mocks.transactionUpdateOne,
  },
}));

vi.mock("../../../../src/models/inventory-balance.model", () => ({
  default: {
    findOneAndUpdate: mocks.inventoryFindOneAndUpdate,
  },
}));

vi.mock("../../../../src/models/stock-movement.model", () => ({
  default: {
    create: mocks.stockMovementCreate,
  },
}));

vi.mock("../../../../src/services/sales/invoice-counter.service", () => ({
  default: {
    next: mocks.invoiceNext,
  },
}));

vi.mock(
  "../../../../src/services/payments/payway-transaction-verification.service",
  () => ({
    default: {
      checkTransaction: mocks.checkTransaction,
    },
  }),
);

vi.mock(
  "../../../../src/services/payments/payway-close-transaction.service",
  () => ({
    default: {
      closeTransaction: mocks.closeTransaction,
    },
  }),
);

import { PayWayPaymentService } from "../../../../src/services/payments/payway-payment.service";

describe("PayWay payment verification", () => {
  const businessId = new mongoose.Types.ObjectId().toString();
  const userId = new mongoose.Types.ObjectId().toString();
  const saleId = new mongoose.Types.ObjectId().toString();
  const paymentTransactionId = new mongoose.Types.ObjectId().toString();

  let service: PayWayPaymentService;
  let transaction: any;
  let sale: any;

  const input = () => ({
    businessId,
    userId,
    saleId,
    paymentTransactionId,
  });

  const approvedResponse = (overrides: Record<string, unknown> = {}) => ({
    status: {
      code: "00",
      message: "Success!",
      tran_id: "PAYWAY-TRANSACTION-001",
    },
    data: {
      payment_status_code: 0,
      payment_status: "APPROVED",
      total_amount: 12.5,
      payment_amount: 12.5,
      payment_currency: "USD",
      ...overrides,
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();

    service = new PayWayPaymentService();

    transaction = {
      _id: new mongoose.Types.ObjectId(paymentTransactionId),
      saleId: new mongoose.Types.ObjectId(saleId),
      idempotencyKey: "payway-idempotency-001",
      merchantTransactionId: "MERCHANT-ORDER-001",
      amount: mongoose.Types.Decimal128.fromString("12.50"),
      currency: "USD",
      status: "pending",
      saleCompletionStatus: "pending",
      verifiedAt: null,
    };

    sale = {
      _id: new mongoose.Types.ObjectId(saleId),
      paymentReservation: {
        lockToken: "reservation-lock-001",
        idempotencyKey: "payway-idempotency-001",
      },
      payments: [],
      items: [],
      grandTotal: "12.50",
      currency: "USD",
    };

    mocks.transactionFindOne.mockResolvedValue(transaction);
    mocks.saleFindOne.mockResolvedValue(sale);
    mocks.checkTransaction.mockResolvedValue(
      approvedResponse({
        payment_status: "PENDING",
        payment_status_code: 1,
      }),
    );
    mocks.transactionFindOneAndUpdate.mockResolvedValue(null);
    mocks.transactionUpdateOne.mockResolvedValue({ modifiedCount: 1 });
    mocks.saleUpdateOne.mockResolvedValue({ modifiedCount: 1 });
    mocks.closeTransaction.mockResolvedValue(undefined);
  });

  it("rejects invalid identifiers before querying the database", async () => {
    await expect(
      service.verifyPayment({
        ...input(),
        saleId: "invalid-id",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(mocks.transactionFindOne).not.toHaveBeenCalled();
  });

  it("returns not found when the payment transaction does not exist", async () => {
    mocks.transactionFindOne.mockResolvedValue(null);

    await expect(service.verifyPayment(input())).rejects.toMatchObject({
      statusCode: 404,
      message: "PayWay payment transaction not found.",
    });

    expect(mocks.saleFindOne).not.toHaveBeenCalled();
  });

  it("rejects a reservation that does not belong to the transaction", async () => {
    sale.paymentReservation.idempotencyKey = "another-payment";

    await expect(service.verifyPayment(input())).rejects.toMatchObject({
      statusCode: 409,
      message: "PayWay payment reservation does not match this transaction.",
    });

    expect(mocks.checkTransaction).not.toHaveBeenCalled();
    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does not complete a sale when PayWay reports a pending payment", async () => {
    const result = await service.verifyPayment(input());

    expect(result).toMatchObject({
      status: "pending",
      saleCompletionStatus: "pending",
      providerPaymentStatus: "PENDING",
      sale: null,
    });

    expect(mocks.checkTransaction).toHaveBeenCalledWith({
      businessId,
      environment: "sandbox",
      merchantTransactionId: "MERCHANT-ORDER-001",
    });

    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("stays pending when PayWay cannot find the just-created transaction yet", async () => {
    mocks.checkTransaction.mockResolvedValue({
      status: {
        code: "6",
        message: "tran_id not found",
        tran_id: "MERCHANT-ORDER-001",
      },
      data: null,
    });

    const result = await service.verifyPayment(input());

    expect(result).toMatchObject({
      status: "pending",
      saleCompletionStatus: "pending",
      providerPaymentStatus: "PENDING",
      sale: null,
    });

    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("rejects an approved payment whose amount does not match", async () => {
    mocks.checkTransaction.mockResolvedValue(
      approvedResponse({ total_amount: 10 }),
    );

    await expect(service.verifyPayment(input())).rejects.toMatchObject({
      statusCode: 409,
      message:
        "PayWay confirmed payment details that do not match the stored transaction.",
    });

    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.inventoryFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("rejects an approved payment whose currency does not match", async () => {
    mocks.checkTransaction.mockResolvedValue(
      approvedResponse({ payment_currency: "KHR" }),
    );

    await expect(service.verifyPayment(input())).rejects.toMatchObject({
      statusCode: 409,
      message:
        "PayWay confirmed payment details that do not match the stored transaction.",
    });

    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.inventoryFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("rejects an approved payment whose actual paid amount does not match", async () => {
    mocks.checkTransaction.mockResolvedValue(
      approvedResponse({ payment_amount: 10 }),
    );

    await expect(service.verifyPayment(input())).rejects.toMatchObject({
      statusCode: 409,
      message:
        "PayWay confirmed payment details that do not match the stored transaction.",
    });

    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.inventoryFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("confirms payment, deducts inventory, records stock movement, and completes the sale", async () => {
    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
      endSession: vi.fn().mockResolvedValue(undefined),
    };

    const query = (value: unknown) => {
      const result = Promise.resolve(value) as Promise<any> & {
        session: ReturnType<typeof vi.fn>;
      };
      result.session = vi.fn().mockResolvedValue(value);
      return result;
    };

    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as any);

    sale.items = [
      {
        productId: new mongoose.Types.ObjectId(),
        productName: "Test product",
        quantity: 2,
      },
    ];

    mocks.checkTransaction.mockResolvedValue(approvedResponse());

    mocks.transactionFindOne.mockImplementation(() => query(transaction));
    mocks.saleFindOne.mockImplementation(() => query(sale));

    mocks.transactionFindOneAndUpdate
      .mockImplementationOnce(async () => {
        transaction.status = "succeeded";
        transaction.verifiedAt = new Date();
        return transaction;
      })
      .mockImplementationOnce(async () => {
        transaction.saleCompletionStatus = "completed";
        return transaction;
      });

    mocks.invoiceNext.mockResolvedValue("INV-TEST-001");
    mocks.inventoryFindOneAndUpdate.mockResolvedValue({
      quantityOnHand: 8,
    });
    mocks.stockMovementCreate.mockResolvedValue([]);
    const completedSale = {
      ...sale,
      status: "completed",
      invoiceNumber: "INV-TEST-001",
    };
    mocks.saleFindOneAndUpdate.mockResolvedValue(completedSale);

    const result = await service.verifyPayment(input());

    expect(result).toMatchObject({
      status: "succeeded",
      saleCompletionStatus: "completed",
      sale: completedSale,
    });

    expect(mocks.checkTransaction).toHaveBeenCalledOnce();
    expect(mocks.invoiceNext).toHaveBeenCalledWith(businessId, session);

    expect(mocks.inventoryFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId,
        productId: sale.items[0].productId,
        quantityOnHand: { $gte: 2 },
        variantId: { $exists: false },
      }),
      { $inc: { quantityOnHand: -2 } },
      expect.objectContaining({ new: true, session }),
    );

    expect(mocks.stockMovementCreate).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          businessId,
          productId: sale.items[0].productId,
          type: "sale",
          quantity: 2,
          quantityBefore: 10,
          quantityAfter: 8,
          reason: "Sale INV-TEST-001",
          performedBy: userId,
          saleId: sale._id,
        }),
      ],
      { session },
    );

    expect(mocks.saleFindOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: sale._id,
        businessId,
        status: "draft",
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          status: "completed",
          invoiceNumber: "INV-TEST-001",
          paymentReservation: null,
        }),
        $push: {
          payments: expect.objectContaining({
            amount: "12.5",
            method: "payway",
            paymentTransactionId: transaction._id,
          }),
        },
      }),
      expect.objectContaining({ new: true, session }),
    );

    expect(session.withTransaction).toHaveBeenCalledOnce();
    expect(session.endSession).toHaveBeenCalledOnce();
  });


  it("returns an already completed payment without repeating side effects", async () => {
    transaction.status = "succeeded";
    transaction.saleCompletionStatus = "completed";

    const completedSale = {
      ...sale,
      status: "completed",
      invoiceNumber: "INV-TEST-001",
    };

    mocks.saleFindOne.mockResolvedValue(completedSale);

    const result = await service.verifyPayment(input());

    expect(result).toMatchObject({
      status: "succeeded",
      saleCompletionStatus: "completed",
      sale: completedSale,
    });

    expect(mocks.checkTransaction).not.toHaveBeenCalled();
    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.inventoryFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.stockMovementCreate).not.toHaveBeenCalled();
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it("requires review when the locked sale total changed before verification", async () => {
    transaction.status = "succeeded";
    sale.grandTotal = "20.00";

    const session = {
      withTransaction: vi.fn(async (callback: () => Promise<void>) => callback()),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    const query = (value: unknown) => {
      const result = Promise.resolve(value) as Promise<any> & {
        session: ReturnType<typeof vi.fn>;
      };
      result.session = vi.fn().mockResolvedValue(value);
      return result;
    };

    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as any);
    mocks.transactionFindOne.mockImplementation(() => query(transaction));
    mocks.saleFindOne.mockImplementation(() => query(sale));
    mocks.transactionUpdateOne.mockImplementation(async () => {
      transaction.saleCompletionStatus = "requires_review";
      return { modifiedCount: 1 };
    });

    const result = await service.verifyPayment(input());

    expect(result.saleCompletionStatus).toBe("requires_review");
    expect(result.sale).toBeNull();
    expect(mocks.transactionUpdateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: transaction._id,
        businessId,
        status: "succeeded",
        saleCompletionStatus: "pending",
      }),
      { $set: { saleCompletionStatus: "requires_review" } },
    );
    expect(mocks.inventoryFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
  });


  it("does not retry automatic completion when the transaction requires manual review", async () => {
    transaction.status = "succeeded";
    transaction.saleCompletionStatus = "requires_review";

    const result = await service.verifyPayment(input());

    expect(result).toMatchObject({
      status: "succeeded",
      saleCompletionStatus: "requires_review",
      sale: null,
    });

    expect(mocks.checkTransaction).not.toHaveBeenCalled();
    expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.inventoryFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mocks.stockMovementCreate).not.toHaveBeenCalled();
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
  });


  it("keeps a confirmed payment retryable when a database transaction fails", async () => {
    const session = {
      withTransaction: vi.fn().mockRejectedValue(
        new Error("MongoDB transaction temporarily unavailable"),
      ),
      endSession: vi.fn().mockResolvedValue(undefined),
    };

    const query = (value: unknown) => {
      const result = Promise.resolve(value) as Promise<any> & {
        session: ReturnType<typeof vi.fn>;
      };
      result.session = vi.fn().mockResolvedValue(value);
      return result;
    };

    vi.spyOn(mongoose, "startSession").mockResolvedValue(session as any);

    sale.items = [];

    mocks.checkTransaction.mockResolvedValue(approvedResponse());
    mocks.transactionFindOne.mockImplementation(() => query(transaction));
    mocks.saleFindOne.mockImplementation(() => query(sale));

    mocks.transactionFindOneAndUpdate.mockImplementationOnce(async () => {
      transaction.status = "succeeded";
      transaction.saleCompletionStatus = "pending";
      return transaction;
    });

    await expect(service.verifyPayment(input())).rejects.toThrow(
      "MongoDB transaction temporarily unavailable",
    );

    expect(transaction.status).toBe("succeeded");
    expect(transaction.saleCompletionStatus).toBe("pending");
    expect(mocks.transactionUpdateOne).not.toHaveBeenCalled();
    expect(mocks.saleFindOneAndUpdate).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledOnce();
  });

  describe("cancelling a pending checkout", () => {
    const cancelInput = () => ({
      businessId,
      saleId,
      paymentTransactionId,
    });

    it("closes the PayWay transaction, marks it cancelled and releases the sale", async () => {
      const cancelled = {
        ...transaction,
        status: "cancelled",
      };
      mocks.transactionFindOneAndUpdate.mockResolvedValue(cancelled);

      const result = await service.cancelPayment(cancelInput());

      expect(mocks.closeTransaction).toHaveBeenCalledWith({
        businessId,
        environment: "sandbox",
        merchantTransactionId: "MERCHANT-ORDER-001",
      });
      expect(mocks.transactionFindOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: transaction._id,
          status: "pending",
          saleCompletionStatus: "pending",
        }),
        { $set: { status: "cancelled" } },
        { new: true },
      );
      expect(mocks.saleUpdateOne).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: saleId,
          businessId,
          status: "draft",
          "paymentReservation.idempotencyKey": "payway-idempotency-001",
        }),
        { $set: { paymentReservation: null } },
      );
      expect(result.status).toBe("cancelled");
    });

    it("does not release the sale when PayWay cannot close the transaction", async () => {
      mocks.closeTransaction.mockRejectedValue(
        new Error("PayWay could not close the transaction."),
      );

      await expect(service.cancelPayment(cancelInput())).rejects.toThrow(
        "PayWay could not close the transaction.",
      );

      expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.saleUpdateOne).not.toHaveBeenCalled();
    });

    it("releases an already-cancelled transaction's stale reservation without closing again", async () => {
      transaction.status = "cancelled";

      const result = await service.cancelPayment(cancelInput());

      expect(result.status).toBe("cancelled");
      expect(mocks.closeTransaction).not.toHaveBeenCalled();
      expect(mocks.transactionFindOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.saleUpdateOne).toHaveBeenCalledOnce();
    });

    it("rejects cancellation after the payment has already completed the sale", async () => {
      transaction.status = "succeeded";
      transaction.saleCompletionStatus = "completed";

      await expect(service.cancelPayment(cancelInput())).rejects.toMatchObject({
        statusCode: 409,
        message: "This PayWay payment is already completed.",
      });

      expect(mocks.closeTransaction).not.toHaveBeenCalled();
      expect(mocks.saleUpdateOne).not.toHaveBeenCalled();
    });
  });

});
